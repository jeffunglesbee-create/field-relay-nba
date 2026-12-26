import { writeFileSync } from 'node:fs';

const CBBD_KEY = process.env.CBBD_API_KEY?.trim();
const redact = (s) => {
  let out = String(s);
  if (CBBD_KEY) out = out.split(CBBD_KEY).join('[REDACTED_CBBD]');
  return out;
};

const lines = [];
const log = (s = '') => { const clean = redact(s); console.log(clean); lines.push(clean); };

async function getJson(url, headers = {}, timeoutMs = 15000) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) {
      log(`  non-JSON from ${url.split('?')[0]} (HTTP ${r.status}, ${text.length}b): ${e.message} | ${JSON.stringify(text.slice(0, 120))}`);
    }
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, bytes: text.length, json, headers: Object.fromEntries(r.headers) };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, error: e.name + ': ' + e.message };
  }
}

log(`=== Live Source Probe (${new Date().toISOString()}) ===`);
log('Purpose: test non-ESPN LIVE data availability for 5-feature roadmap');

// ===== 1. CBBD: plays endpoint, WP, shot coords (live or recent) =====
log('\n## 1. CBBD /plays (WP + shot coordinates)');
if (!CBBD_KEY) {
  log('CBBD_API_KEY not set — skipping');
} else {
  const h = { Authorization: `Bearer ${CBBD_KEY}`, Accept: 'application/json' };

  // Check account budget
  const info = await getJson('https://api.collegebasketballdata.com/info', h);
  if (info.ok && info.json) {
    log(`account: tier=${info.json.tier} remaining=${info.json.callsRemaining} shared=${info.json.sharedPool} products=${JSON.stringify(info.json.products)}`);
  }

  // Scoreboard: get a game ID
  const sb = await getJson('https://api.collegebasketballdata.com/scoreboard', h);
  log(`/scoreboard: status=${sb.status} games=${Array.isArray(sb.json) ? sb.json.length : 'n/a'}`);

  let gameId = null;
  let gameLabel = '';
  if (Array.isArray(sb.json)) {
    // Prefer live, then final, then any
    const live = sb.json.find(g => g.status === 'in_progress');
    const fin = sb.json.find(g => g.status === 'final' || g.status === 'complete');
    const pick = live || fin || sb.json[0];
    if (pick) {
      gameId = pick.id;
      gameLabel = `${pick.awayTeam?.team || '?'} @ ${pick.homeTeam?.team || '?'} (${pick.status})`;
      log(`  picked: ${gameLabel} id=${gameId}`);
    }
  }

  // If no scoreboard games, find a recent completed game
  if (!gameId) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
    for (const d of [yesterday, twoDaysAgo]) {
      const gm = await getJson(`https://api.collegebasketballdata.com/games?startDateRange=${d}T00:00:00Z&endDateRange=${d}T23:59:59Z`, h);
      log(`/games (${d}): status=${gm.status} len=${Array.isArray(gm.json) ? gm.json.length : 'n/a'}`);
      if (Array.isArray(gm.json) && gm.json.length > 0) {
        const fin = gm.json.find(g => g.status === 'final' || g.homePoints != null) || gm.json[0];
        gameId = fin.id;
        gameLabel = `${fin.awayTeam || '?'} @ ${fin.homeTeam || '?'} (${fin.status || d})`;
        log(`  picked: id=${gameId} ${gameLabel}`);
        break;
      }
    }
  }

  if (gameId) {
    // The correct endpoint is /plays/game/{id} (confirmed 2026-12-15 probe: 464 plays, 200 OK)
    for (const path of [`/plays/game/${gameId}`, `/plays?gameId=${gameId}`]) {
      const r = await getJson(`https://api.collegebasketballdata.com${path}`, h);
      log(`${path}: status=${r.status} isArray=${Array.isArray(r.json)} len=${Array.isArray(r.json) ? r.json.length : 'n/a'}`);
      if (r.ok && Array.isArray(r.json) && r.json.length > 0) {
        // Key question 1: does it have homeWinProbability?
        const withWP = r.json.filter(p => p.homeWinProbability != null);
        log(`  plays with homeWinProbability: ${withWP.length} of ${r.json.length}`);

        // Key question 2: does it have shot coordinates?
        const withShot = r.json.filter(p => p.shotInfo?.location);
        const shotsMade = r.json.filter(p => p.shotInfo?.made === true);
        const shotsMissed = r.json.filter(p => p.shotInfo?.made === false);
        log(`  shooting plays: ${withShot.length} with coords, ${shotsMade.length} made, ${shotsMissed.length} missed`);

        // Key question 3: tournament and seed fields?
        const withTournament = r.json.filter(p => p.tournament);
        const withSeed = r.json.filter(p => p.teamSeed != null);
        log(`  tournament field: ${withTournament.length > 0 ? withTournament[0].tournament : 'none'}`);
        log(`  seed fields present: ${withSeed.length > 0}`);

        // Sample a shot with coords
        if (withShot.length > 0) {
          const s = withShot[0];
          log(`  sample shot: x=${s.shotInfo.location.x} y=${s.shotInfo.location.y} made=${s.shotInfo.made} range=${s.shotInfo.range} shooter=${s.shotInfo.shooter?.name} WP=${s.homeWinProbability} period=${s.period} clock=${s.clock}`);
        }
        // Sample a WP play
        if (withWP.length > 0) {
          const p = withWP[Math.floor(withWP.length / 2)]; // mid-game
          log(`  mid-game WP: homeWP=${p.homeWinProbability} score=${p.homeScore}-${p.awayScore} period=${p.period} clock=${p.clock} type=${p.playType}`);
        }
        // First play keys
        log(`  play keys: ${Object.keys(r.json[0]).join(', ')}`);
        break;
      }
    }

    // Also try shooting plays only (correct endpoint: /plays/game/{id})
    const shoots = await getJson(`https://api.collegebasketballdata.com/plays/game/${gameId}?shootingPlaysOnly=true`, h);
    log(`/plays/game/${gameId}?shootingPlaysOnly=true: status=${shoots.status} len=${Array.isArray(shoots.json) ? shoots.json.length : 'n/a'}`);
    if (Array.isArray(shoots.json) && shoots.json.length > 0) {
      const withCoords = shoots.json.filter(p => p.shotInfo?.location);
      log(`  ${withCoords.length} of ${shoots.json.length} shooting plays have coordinates`);
    }

    // Try tournament-specific endpoint (correct path: /plays/tournament/{name})
    const tourney = await getJson('https://api.collegebasketballdata.com/plays/tournament/NCAA?season=2026&shootingPlaysOnly=true', h);
    log(`/plays/tournament/NCAA?season=2026: status=${tourney.status} len=${Array.isArray(tourney.json) ? tourney.json.length : 'n/a'}`);
  }

  // Check metered-call cost
  const info2 = await getJson('https://api.collegebasketballdata.com/info', h);
  if (info2.ok && info2.json) {
    log(`account after probe: remaining=${info2.json.callsRemaining} (spent ${(info.json?.callsRemaining || 0) - (info2.json.callsRemaining || 0)} on this probe)`);
  }
}

// ===== 2. NBA CDN: live PBP with shot coordinates =====
log('\n## 2. NBA CDN live (cdn.nba.com)');
const nbaSb = await getJson('https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json', {
  'User-Agent': 'Mozilla/5.0', Referer: 'https://www.nba.com/',
});
log(`todaysScoreboard: status=${nbaSb.status} ms=${nbaSb.ms} games=${nbaSb.json?.scoreboard?.games?.length ?? 'n/a'}`);
const nbaGames = nbaSb.json?.scoreboard?.games || [];
if (nbaGames.length > 0) {
  for (const g of nbaGames.slice(0, 3)) {
    log(`  ${g.awayTeam?.teamTricode} @ ${g.homeTeam?.teamTricode} | status=${g.gameStatusText} | gid=${g.gameId}`);
  }
  // Pick a live game or the first one
  const pick = nbaGames.find(g => g.gameStatus === 2) || nbaGames[0];
  const pbp = await getJson(`https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_${pick.gameId}.json`, {
    'User-Agent': 'Mozilla/5.0', Referer: 'https://www.nba.com/',
  });
  log(`playbyplay_${pick.gameId}: status=${pbp.status} ms=${pbp.ms}`);
  const actions = pbp.json?.game?.actions || [];
  const withXY = actions.filter(a => typeof a.x === 'number' && typeof a.y === 'number');
  log(`  total actions=${actions.length} with x/y=${withXY.length}`);
  if (withXY.length > 0) {
    const s = withXY[0];
    log(`  sample: type=${s.actionType} sub=${s.subType} result=${s.shotResult} x=${s.x} y=${s.y} xLeg=${s.xLegacy} yLeg=${s.yLegacy} area=${s.area} side=${s.sideOfCourt} dist=${s.shotDistance} player=${s.playerNameI}`);
  }
  // Check for WP field
  const wpCheck = actions.find(a => a.winProbability !== undefined || a.wp !== undefined || a.homeWinProbability !== undefined);
  log(`  WP field present: ${wpCheck ? 'YES — ' + JSON.stringify(Object.keys(wpCheck).filter(k => /win|wp|prob/i.test(k))) : 'NO'}`);
  // Show all unique action keys
  if (actions.length > 0) {
    const allKeys = new Set();
    for (const a of actions) for (const k of Object.keys(a)) allKeys.add(k);
    log(`  all action keys: ${[...allKeys].sort().join(', ')}`);
  }
}

// ===== 3. World Rugby API (keyless) =====
log('\n## 3. World Rugby API (api.world.rugby)');
const wrRank = await getJson('https://api.world.rugby/v2/rankings/mru');
log(`/v2/rankings/mru: status=${wrRank.status} ms=${wrRank.ms}`);
if (wrRank.ok && wrRank.json?.entries) {
  log(`  teams ranked: ${wrRank.json.entries.length}`);
  const top5 = wrRank.json.entries.slice(0, 5).map(e => `${e.pos}. ${e.team?.name} (${e.pts})`);
  log(`  top 5: ${top5.join(', ')}`);
}

// Six Nations fixtures (Feb-Mar 2027 for next edition, or 2026 for recent)
for (const year of [2027, 2026]) {
  const sixN = await getJson(`https://api.world.rugby/v2/match?sport=mru&pageSize=20&sort=asc&startDate=${year}-02-01&endDate=${year}-04-01`);
  log(`Six Nations ${year} fixtures: status=${sixN.status} matches=${sixN.json?.content?.length ?? sixN.json?.length ?? 'n/a'}`);
  if (sixN.ok && (sixN.json?.content?.length > 0 || (Array.isArray(sixN.json) && sixN.json.length > 0))) {
    const matches = sixN.json?.content || sixN.json;
    for (const m of matches.slice(0, 3)) {
      const home = m.teams?.[0]?.name || m.homeTeam?.name || '?';
      const away = m.teams?.[1]?.name || m.awayTeam?.name || '?';
      const score = m.scores ? `${m.scores[0]?.points || 0}-${m.scores[1]?.points || 0}` : '?';
      log(`  ${home} v ${away} | ${m.status || '?'} ${score} | venue=${m.venue?.name || '?'} | ${m.time?.label || m.date || '?'}`);
    }
    // Show keys from a match
    if (matches[0]) {
      log(`  match keys: ${Object.keys(matches[0]).join(', ')}`);
    }
    break;
  }
}

// Live matches right now
const wrLive = await getJson('https://api.world.rugby/v2/match?sport=mru&status=L');
log(`live rugby matches: status=${wrLive.status} count=${wrLive.json?.content?.length ?? wrLive.json?.length ?? 0}`);

// Try a known match detail (scoring timeline)
const wrRecent = await getJson('https://api.world.rugby/v2/match?sport=mru&pageSize=5&sort=desc&status=C');
log(`recent completed matches: status=${wrRecent.status}`);
if (wrRecent.ok) {
  const matches = wrRecent.json?.content || wrRecent.json || [];
  if (matches.length > 0 && matches[0].matchId) {
    const mid = matches[0].matchId;
    const detail = await getJson(`https://api.world.rugby/v2/match/${mid}/timeline`);
    log(`/match/${mid}/timeline: status=${detail.status} events=${Array.isArray(detail.json) ? detail.json.length : detail.json?.events?.length ?? 'n/a'}`);
    if (detail.ok) {
      const events = detail.json?.events || (Array.isArray(detail.json) ? detail.json : []);
      if (events.length > 0) {
        log(`  sample event: ${JSON.stringify(events[0]).slice(0, 300)}`);
      }
    }
    // Also try stats
    const stats = await getJson(`https://api.world.rugby/v2/match/${mid}/stats`);
    log(`/match/${mid}/stats: status=${stats.status}`);
    if (stats.ok && stats.json) {
      log(`  stats keys: ${Object.keys(stats.json).join(', ')}`);
    }
  }
}

// ===== 4. NFL: any free live source? =====
log('\n## 4. NFL live sources');
// NFL shield (auth-gated)
const shield = await getJson('https://api.nfl.com/v3/shield/', { Accept: 'application/json' }, 10000);
log(`api.nfl.com/v3/shield: status=${shield.status}`);

// NFL data API (site.api)
const nflSite = await getJson('https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard');
log(`ESPN NFL scoreboard (baseline): status=${nflSite.status} games=${nflSite.json?.events?.length ?? 'n/a'}`);
if (nflSite.ok && nflSite.json?.events?.length > 0) {
  const e = nflSite.json.events[0];
  const comp = e.competitions?.[0];
  log(`  ${comp?.competitors?.[1]?.team?.abbreviation || '?'} @ ${comp?.competitors?.[0]?.team?.abbreviation || '?'} | status=${e.status?.type?.description}`);
}

// nflverse: check if today's data is available (it won't be during live games)
// Just note the latency constraint
log('  nflverse: post-game only (~4h after final). No live endpoint.');

// ===== 5. ATP Tour API =====
log('\n## 5. ATP Tour API (live scores)');
const atpScores = await getJson('https://app.atptour.com/api/v2/gateway/scores');
log(`/scores: status=${atpScores.status} ms=${atpScores.ms}`);
if (atpScores.ok && atpScores.json) {
  const matches = atpScores.json?.matches || atpScores.json?.data || [];
  log(`  live matches: ${Array.isArray(matches) ? matches.length : 'check shape'}`);
  if (Array.isArray(matches) && matches.length > 0) {
    log(`  sample: ${JSON.stringify(matches[0]).slice(0, 300)}`);
  } else {
    log(`  response keys: ${Object.keys(atpScores.json).join(', ')}`);
  }
}

// ===== Summary =====
log('\n## Summary: live capability per sport');
log('  NBA:   nba.com CDN — live PBP + shot x/y (no WP)');
log('  CBB:   CBBD /plays — per-play WP + shot x/y (verify live-game availability above)');
log('  NFL:   NO free live source found (nflverse post-game, ESPN only live option)');
log('  Rugby: World Rugby API — fixtures, results, rankings (verify timeline above)');
log('  Tennis: ATP Tour API — live scores (relay already proxies)');

writeFileSync('outbox/probe-live-sources-latest.txt', lines.join('\n') + '\n');
log('\nArtifact: outbox/probe-live-sources-latest.txt');
