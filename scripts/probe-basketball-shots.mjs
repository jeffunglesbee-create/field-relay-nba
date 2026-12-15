import { writeFileSync } from 'node:fs';

const CBBD_KEY = process.env.CBBD_API_KEY?.trim();
const BBS_KEY = process.env.BBS_API_KEY?.trim();
const redact = (s) => {
  let out = String(s);
  if (CBBD_KEY) out = out.split(CBBD_KEY).join('[REDACTED_CBBD]');
  if (BBS_KEY) out = out.split(BBS_KEY).join('[REDACTED_BBS]');
  return out;
};

const lines = [];
const log = (s = '') => {
  const clean = redact(s);
  console.log(clean);
  lines.push(clean);
};

async function getJson(url, headers = {}, timeoutMs = 15000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch (e) {
      // A body that is not JSON (an HTML block page, a challenge, a cut-off read) is what a
      // probe exists to report. json stays null for the callers, so it is said here, at the
      // one place every request passes through, with the start of what came back.
      log(`  non-JSON body from ${url.split('?')[0]} (HTTP ${r.status}, ${text.length} bytes): ${e.message} | starts: ${JSON.stringify(text.slice(0, 120))}`);
    }
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, bytes: text.length, json, text: text.slice(0, 400) };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: e.name + ': ' + e.message };
  }
}

log(`=== Basketball Shot-Chart Source Probe (${new Date().toISOString()}) ===`);

// 1. CBBD (api.collegebasketballdata.com)
log('\n## 1. CBBD (api.collegebasketballdata.com)');
if (!CBBD_KEY) {
  log('CBBD_API_KEY not set');
} else {
  const h = { Authorization: `Bearer ${CBBD_KEY}`, Accept: 'application/json' };
  for (const specPath of ['/swagger/v1/swagger.json', '/openapi.json', '/api-docs/swagger.json', '/docs/json']) {
    const r = await getJson(`https://api.collegebasketballdata.com${specPath}`, h, 10000);
    log(`spec ${specPath}: status=${r.status} bytes=${r.bytes || 0}${r.error ? ' err=' + r.error : ''}`);
    if (r.ok && r.json && r.json.paths) {
      const paths = Object.keys(r.json.paths).filter((p) => /play|shot|shoot|loc|chart/i.test(p));
      log(`  matching paths: ${paths.join(', ') || 'none'}`);
      break;
    }
  }
  const sb = await getJson('https://api.collegebasketballdata.com/scoreboard', h, 15000);
  log(`/scoreboard: status=${sb.status} isArray=${Array.isArray(sb.json)} len=${Array.isArray(sb.json) ? sb.json.length : 'n/a'}`);
  let gameId = null;
  if (Array.isArray(sb.json) && sb.json.length > 0) {
    gameId = sb.json[0].id || sb.json[0].gameId;
    log(`  sample scoreboard keys: ${Object.keys(sb.json[0]).join(', ')} (id=${gameId})`);
  }
  if (!gameId) {
    const gm = await getJson('https://api.collegebasketballdata.com/games?startDateRange=2026-12-13T00:00:00Z&endDateRange=2026-12-14T23:59:59Z', h, 15000);
    log(`/games (2026-12-13..14): status=${gm.status} len=${Array.isArray(gm.json) ? gm.json.length : 'n/a'}`);
    if (Array.isArray(gm.json) && gm.json.length > 0) {
      const fin = gm.json.find((g) => g.status === 'final' || g.homePoints != null) || gm.json[0];
      gameId = fin.id;
      log(`  sample game id=${gameId} status=${fin.status}`);
    }
  }
  if (gameId) {
    for (const p of [`/plays/game/${gameId}`, `/plays?gameId=${gameId}`, `/games/shots?gameId=${gameId}`, `/shots?gameId=${gameId}`]) {
      const r = await getJson(`https://api.collegebasketballdata.com${p}`, h, 15000);
      log(`${p}: status=${r.status} isArray=${Array.isArray(r.json)} len=${Array.isArray(r.json) ? r.json.length : 'n/a'}${r.error ? ' err=' + r.error : ''}`);
      if (r.ok && Array.isArray(r.json) && r.json.length > 0) {
        const shot = r.json.find((x) => x.shootingPlay || x.shotInfo || x.x != null || x.coordinate) || r.json[0];
        log(`  sample play keys: ${Object.keys(shot).join(', ')}`);
        log(`  sample play: ${JSON.stringify(shot).slice(0, 400)}`);
      }
    }
  }
}

// 2. NBA CDN (cdn.nba.com)
log('\n## 2. NBA CDN (cdn.nba.com)');
const nbaSb = await getJson('https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json', {
  'User-Agent': 'Mozilla/5.0',
  Referer: 'https://www.nba.com/',
});
log(`todaysScoreboard_00.json: status=${nbaSb.status} ms=${nbaSb.ms}${nbaSb.error ? ' err=' + nbaSb.error : ''}`);
const nbaGames = nbaSb.json?.scoreboard?.games || [];
log(`  games=${nbaGames.length}`);
if (nbaGames.length > 0) {
  const g = nbaGames.find((x) => x.gameStatus >= 2) || nbaGames[0];
  const pbp = await getJson(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${g.gameId}.json`, {
    'User-Agent': 'Mozilla/5.0',
    Referer: 'https://www.nba.com/',
  });
  log(`  playbyplay_${g.gameId}.json: status=${pbp.status} ms=${pbp.ms}`);
  const actions = pbp.json?.game?.actions || [];
  const withXY = actions.filter((a) => typeof a.x === 'number' && typeof a.y === 'number');
  log(`  actions=${actions.length} withXY=${withXY.length}`);
  if (withXY[0]) log(`  sample action: ${JSON.stringify({ actionType: withXY[0].actionType, subType: withXY[0].subType, shotResult: withXY[0].shotResult, x: withXY[0].x, y: withXY[0].y, xLegacy: withXY[0].xLegacy, yLegacy: withXY[0].yLegacy })}`);
}

// 3. stats.nba.com shotchartdetail
log('\n## 3. stats.nba.com shotchartdetail');
const sc = await getJson(
  'https://stats.nba.com/stats/shotchartdetail?LeagueID=00&Season=2026-27&SeasonType=Regular+Season&TeamID=0&PlayerID=0&GameID=&Outcome=&Location=&Month=0&SeasonSegment=&DateFrom=&DateTo=&OpponentTeamID=0&VsConference=&VsDivision=&Position=&RookieYear=&GameSegment=&Period=0&LastNGames=1&ContextMeasure=FGA',
  {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    Referer: 'https://www.nba.com/stats/',
    Origin: 'https://www.nba.com',
  },
  15000
);
log(`shotchartdetail: status=${sc.status} ms=${sc.ms} bytes=${sc.bytes || 0}${sc.error ? ' err=' + sc.error : ''}`);
if (sc.ok && sc.json?.resultSets?.[0]) {
  const rs = sc.json.resultSets[0];
  log(`  headers: ${rs.headers.join(', ')} rows=${rs.rowSet.length}`);
}

// 4. NCAA Casablanca (data.ncaa.com)
log('\n## 4. NCAA Casablanca (data.ncaa.com)');
const ncaaSb = await getJson('https://data.ncaa.com/casablanca/scoreboard/basketball-men/d1/2026/12/13/scoreboard.json', { 'User-Agent': 'Mozilla/5.0' }, 15000);
log(`ncaa scoreboard 2026-12-13: status=${ncaaSb.status} ms=${ncaaSb.ms} games=${ncaaSb.json?.games?.length ?? 'n/a'}${ncaaSb.error ? ' err=' + ncaaSb.error : ''}`);
if (ncaaSb.ok && ncaaSb.json?.games?.[0]?.game?.url) {
  const u = ncaaSb.json.games[0].game.url;
  const pbp = await getJson(`https://data.ncaa.com/casablanca${u}/pbp.json`, { 'User-Agent': 'Mozilla/5.0' }, 15000);
  log(`  ncaa pbp.json (${u}): status=${pbp.status} bytes=${pbp.bytes || 0}`);
  if (pbp.ok && pbp.json) {
    log(`  ncaa pbp keys: ${Object.keys(pbp.json).join(', ')}`);
  }
}

// 5. Big Balls Sports Data (bigballsdata.com)
log('\n## 5. Big Balls Sports Data (api.bigballsdata.com)');
const bbsEndpoints = await getJson('https://bigballsdata.com/league-endpoints.json', { Accept: 'application/json' }, 10000);
log(`league-endpoints.json: status=${bbsEndpoints.status} bytes=${bbsEndpoints.bytes || 0}${bbsEndpoints.error ? ' err=' + bbsEndpoints.error : ''}`);
const bbsSpec = await getJson('https://bigballsdata.com/openapi.json', { Accept: 'application/json' }, 10000);
log(`openapi.json: status=${bbsSpec.status} bytes=${bbsSpec.bytes || 0}${bbsSpec.error ? ' err=' + bbsSpec.error : ''}`);
if (bbsSpec.ok && bbsSpec.json?.paths) {
  const shotPaths = Object.keys(bbsSpec.json.paths).filter((p) => /shot|play/i.test(p));
  log(`  matching shot/play paths: ${shotPaths.join(', ') || 'none'}`);
}
if (!BBS_KEY) {
  const noKey = await getJson('https://api.bigballsdata.com/v1/matches?league=nba&limit=5', { Accept: 'application/json' }, 10000);
  log(`unauthenticated /v1/matches?league=nba: status=${noKey.status} body=${noKey.text}`);
  log('BBS_API_KEY not set (add secret BBS_API_KEY to test keyed/Pro shot endpoints)');
} else {
  const bh = { Authorization: `Bearer ${BBS_KEY}`, Accept: 'application/json' };
  const matches = await getJson('https://api.bigballsdata.com/v1/matches?league=nba&limit=5', bh, 15000);
  log(`/v1/matches?league=nba: status=${matches.status} count=${matches.json?.data?.length ?? 'n/a'}${matches.error ? ' err=' + matches.error : ''}`);
  const pShots = await getJson('https://api.bigballsdata.com/v1/players/1/shots?limit=5', bh, 15000);
  log(`/v1/players/1/shots: status=${pShots.status} body=${pShots.text}`);
  const matchId = matches.json?.data?.find((m) => m.match_id)?.match_id;
  if (matchId) {
    const gShots = await getJson(`https://api.bigballsdata.com/v1/nba/games/${matchId}/shots`, bh, 15000);
    log(`/v1/nba/games/${matchId}/shots: status=${gShots.status} body=${gShots.text}`);
  }
}

writeFileSync('outbox/probe-basketball-shots-latest.txt', lines.join('\n') + '\n');
