// One-shot read-only probe for under-the-radar AFL data sources.
// Checks:
//  1) aflapi.afl.com.au v2 (find a concluded 2026 AFL Men's match + known AFLW GF CD_M20262641601)
//  2) api.afl.com.au/cfs/afl/WMCTok anonymous token mint (never logs raw token)
//  3) CFS endpoints with x-media-mis-token:
//     - /cfs/commentaryFeed/{id}
//     - /cfs/afl/matchInterchange/{id}
//     - /cfs/afl/coach/match/{id}/teamStats
//     - /cfs/afl/matchItem/{id}
//  4) StatsPro (/statspro/playersStats/seasons/{seasonProviderId}?includeBenchmarks=true)
//  5) SuperCoach AFL 2026 (no auth)
//  6) Squiggle API sanity check (models count)
//  7) Betfair IPS geo-block check (expected 403/block from US runner)
//
// Writes compact shape summary JSON to outbox/probe-afl-under-the-radar-<ts>.json

import { writeFileSync, mkdirSync } from 'node:fs';

const UA = 'FIELD-Relay-Probe/1.0 (https://github.com/jeffunglesbee-create/field-relay-nba)';
const AFL_ORIGIN = {
  Origin: 'https://www.afl.com.au',
  Referer: 'https://www.afl.com.au/',
  'User-Agent': UA,
};

function clip(val, depth = 0) {
  if (val == null || typeof val === 'number' || typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.length > 180 ? val.slice(0, 180) + '…' : val;
  if (depth >= 2) {
    if (Array.isArray(val)) return `[Array(${val.length})]`;
    return `{Object keys=${Object.keys(val).slice(0, 8).join(',')}}`;
  }
  if (Array.isArray(val)) {
    return val.slice(0, 2).map((x) => clip(x, depth + 1));
  }
  const out = {};
  for (const k of Object.keys(val).slice(0, 14)) {
    out[k] = clip(val[k], depth + 1);
  }
  return out;
}

async function fetchJson(url, opts = {}) {
  const started = Date.now();
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), opts.timeoutMs ?? 12000);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: opts.headers ?? { 'User-Agent': UA },
      signal: ac.signal,
    });
    const text = await res.text();
    const elapsedMs = Date.now() - started;
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON */ }
    return {
      ok: res.ok,
      status: res.status,
      elapsedMs,
      bytes: Buffer.byteLength(text, 'utf8'),
      contentType: res.headers.get('content-type') || '',
      json,
      textHead: json ? null : text.slice(0, 220),
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      elapsedMs: Date.now() - started,
      error: err?.name === 'AbortError' ? 'timeout' : String(err?.message || err),
    };
  } finally {
    clearTimeout(t);
  }
}

function summarize(res) {
  const base = {
    status: res.status,
    ok: res.ok,
    elapsedMs: res.elapsedMs,
    bytes: res.bytes ?? 0,
    contentType: res.contentType ?? '',
  };
  if (res.error) return { ...base, error: res.error };
  if (!res.json) return { ...base, textHead: res.textHead };
  const j = res.json;
  if (Array.isArray(j)) {
    return { ...base, isArray: true, count: j.length, sample: clip(j.slice(0, 2)) };
  }
  const keys = Object.keys(j);
  const summary = { ...base, topKeys: keys.slice(0, 25), keyCount: keys.length };
  // Detect primary array payloads for commentary / stats
  for (const k of keys) {
    if (Array.isArray(j[k])) {
      summary[`len_${k}`] = j[k].length;
    }
  }
  summary.sample = clip(j);
  return summary;
}

async function main() {
  const ts = new Date().toISOString();
  const report = {
    ts,
    purpose: 'Probe under-the-radar AFL data sources (WMCTok, CFS commentaryFeed, matchInterchange, coach teamStats, StatsPro, SuperCoach, Squiggle, Betfair IPS)',
    results: {},
  };

  // 1) Find a concluded 2026 AFL Men's match + compSeason providerId
  let aflMatchProviderId = null;
  let aflSeasonProviderId = null;
  const aflList = await fetchJson(
    'https://aflapi.afl.com.au/afl/v2/matches?competitionId=1&compSeasonId=85&pageSize=3',
    { headers: AFL_ORIGIN }
  );
  report.results.aflapi_matches_r1 = summarize(aflList);
  if (aflList.ok && aflList.json?.matches?.length) {
    const m = aflList.json.matches.find((x) => x.status === 'CONCLUDED') || aflList.json.matches[0];
    aflMatchProviderId = m?.providerId || null;
    aflSeasonProviderId = m?.compSeason?.providerId || null;
    report.results.afl_picked = {
      id: m?.id,
      providerId: aflMatchProviderId,
      compSeasonProviderId: aflSeasonProviderId,
      status: m?.status,
      utcStartTime: m?.utcStartTime,
      home: m?.home?.team?.name,
      away: m?.away?.team?.name,
    };
  }

  // Known 2026 AFLW Grand Final from outbox/aflw-source-read-20261122.md
  const aflwMatchProviderId = 'CD_M20262641601';

  // 2) Try minting WMCTok (POST first, fallback GET)
  let token = null;
  const tokPost = await fetchJson('https://api.afl.com.au/cfs/afl/WMCTok', {
    method: 'POST',
    headers: AFL_ORIGIN,
  });
  report.results.wmctok_post = {
    status: tokPost.status,
    ok: tokPost.ok,
    elapsedMs: tokPost.elapsedMs,
    bytes: tokPost.bytes ?? 0,
    contentType: tokPost.contentType ?? '',
    topKeys: tokPost.json ? Object.keys(tokPost.json) : null,
    hasToken: Boolean(tokPost.json?.token),
    tokenLen: tokPost.json?.token ? String(tokPost.json.token).length : 0,
    error: tokPost.error ?? null,
    textHead: tokPost.json ? null : tokPost.textHead,
  };
  if (tokPost.ok && tokPost.json?.token) {
    token = String(tokPost.json.token);
  } else {
    const tokGet = await fetchJson('https://api.afl.com.au/cfs/afl/WMCTok', {
      method: 'GET',
      headers: AFL_ORIGIN,
    });
    report.results.wmctok_get = {
      status: tokGet.status,
      ok: tokGet.ok,
      elapsedMs: tokGet.elapsedMs,
      bytes: tokGet.bytes ?? 0,
      contentType: tokGet.contentType ?? '',
      topKeys: tokGet.json ? Object.keys(tokGet.json) : null,
      hasToken: Boolean(tokGet.json?.token),
      tokenLen: tokGet.json?.token ? String(tokGet.json.token).length : 0,
      error: tokGet.error ?? null,
      textHead: tokGet.json ? null : tokGet.textHead,
    };
    if (tokGet.ok && tokGet.json?.token) {
      token = String(tokGet.json.token);
    }
  }

  // 3) Probe CFS endpoints with token (if minted)
  const cfsHeaders = token
    ? { ...AFL_ORIGIN, 'x-media-mis-token': token }
    : AFL_ORIGIN;

  const targets = [];
  if (aflMatchProviderId) targets.push(['afl', aflMatchProviderId]);
  targets.push(['aflw_gf', aflwMatchProviderId]);

  for (const [label, mid] of targets) {
    const commentary = await fetchJson(`https://api.afl.com.au/cfs/commentaryFeed/${mid}`, { headers: cfsHeaders });
    report.results[`cfs_commentaryFeed_${label}`] = summarize(commentary);
    // Keep extra first/last items if it's an array of commentary items
    if (commentary.ok && Array.isArray(commentary.json?.items)) {
      report.results[`cfs_commentaryFeed_${label}`].firstItems = clip(commentary.json.items.slice(0, 3), 0);
      report.results[`cfs_commentaryFeed_${label}`].lastItems = clip(commentary.json.items.slice(-2), 0);
    }

    const interchange = await fetchJson(`https://api.afl.com.au/cfs/afl/matchInterchange/${mid}`, { headers: cfsHeaders });
    report.results[`cfs_matchInterchange_${label}`] = summarize(interchange);

    const coachStats = await fetchJson(`https://api.afl.com.au/cfs/afl/coach/match/${mid}/teamStats`, { headers: cfsHeaders });
    report.results[`cfs_coach_teamStats_${label}`] = summarize(coachStats);

    const matchItem = await fetchJson(`https://api.afl.com.au/cfs/afl/matchItem/${mid}`, { headers: cfsHeaders });
    const miSum = summarize(matchItem);
    if (matchItem.ok && matchItem.json?.match) {
      miSum.matchStatus = matchItem.json.match.status;
    }
    report.results[`cfs_matchItem_${label}`] = miSum;
  }

  // 4) StatsPro (if we have a seasonProviderId)
  const spSeason = aflSeasonProviderId || 'CD_S2026014';
  const sp = await fetchJson(
    `https://api.afl.com.au/statspro/playersStats/seasons/${spSeason}?includeBenchmarks=true`,
    { headers: cfsHeaders }
  );
  report.results.statspro_players_season = summarize(sp);

  // 5) SuperCoach AFL 2026 (no auth, not geo-blocked per spec)
  const scSettings = await fetchJson('https://www.supercoach.com.au/2026/api/afl/classic/v1/settings');
  report.results.supercoach_settings = summarize(scSettings);

  const scFixtures = await fetchJson('https://www.supercoach.com.au/2026/api/afl/classic/v1/fixtures');
  report.results.supercoach_fixtures = summarize(scFixtures);

  const scPlayers = await fetchJson('https://www.supercoach.com.au/2026/api/afl/classic/v1/players-cf?embed=notes,positions');
  const scPSum = summarize(scPlayers);
  if (scPlayers.ok && Array.isArray(scPlayers.json) && scPlayers.json[0]) {
    scPSum.firstPlayerKeys = Object.keys(scPlayers.json[0]);
    scPSum.hasPpts1 = 'ppts1' in scPlayers.json[0];
  }
  report.results.supercoach_players = scPSum;

  // 6) Squiggle API sanity check
  const sqSources = await fetchJson('https://api.squiggle.com.au/?q=sources');
  report.results.squiggle_sources = summarize(sqSources);

  // 7) Betfair IPS geo-block check
  const bf = await fetchJson('https://ips.betfair.com.au/inplayservice/v1/eventDetails?alt=json&eventIds=1');
  report.results.betfair_ips = summarize(bf);

  mkdirSync('outbox', { recursive: true });
  const stamp = ts.replace(/[:.]/g, '-');
  const outPath = `outbox/probe-afl-under-the-radar-${stamp}.json`;
  writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${outPath}`);
  console.log(JSON.stringify({
    ts,
    afl_picked: report.results.afl_picked,
    wmctok_post: { status: report.results.wmctok_post.status, hasToken: report.results.wmctok_post.hasToken, tokenLen: report.results.wmctok_post.tokenLen },
    wmctok_get: report.results.wmctok_get ? { status: report.results.wmctok_get.status, hasToken: report.results.wmctok_get.hasToken, tokenLen: report.results.wmctok_get.tokenLen } : 'skipped',
    commentary_afl: report.results.cfs_commentaryFeed_afl?.status,
    commentary_aflw_gf: report.results.cfs_commentaryFeed_aflw_gf?.status,
    interchange_afl: report.results.cfs_matchInterchange_afl?.status,
    coach_afl: report.results.cfs_coach_teamStats_afl?.status,
    matchItem_aflw_status: report.results.cfs_matchItem_aflw_gf?.matchStatus,
    statspro: report.results.statspro_players_season?.status,
    supercoach_settings: report.results.supercoach_settings?.status,
    supercoach_players: report.results.supercoach_players?.status,
    squiggle_sources: report.results.squiggle_sources?.status,
    betfair_ips: report.results.betfair_ips?.status,
  }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
