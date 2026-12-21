// Read-only fetch: pull NHL pptReplayUrl (~10 FPS puck & player tracking) + shift charts for NYR @ NYI 2026020582
import fs from 'node:fs';
import path from 'node:path';

const GAME_ID = '2026020582';
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Referer': 'https://www.nhl.com/',
  'Origin': 'https://www.nhl.com',
};

const pbpUrl = `https://api-web.nhle.com/v1/gamecenter/${GAME_ID}/play-by-play`;
const pbpRes = await fetch(pbpUrl, { headers: HEADERS });
if (!pbpRes.ok) throw new Error(`NHL PBP HTTP ${pbpRes.status}`);
const pbp = await pbpRes.json();

// Check landing as well (sometimes pptReplayUrl lives on landing.summary.scoring[].goals[])
let landingGoals = [];
try {
  const landRes = await fetch(`https://api-web.nhle.com/v1/gamecenter/${GAME_ID}/landing`, { headers: HEADERS });
  if (landRes.ok) {
    const land = await landRes.json();
    for (const p of (land.summary?.scoring || [])) {
      for (const g of (p.goals || [])) landingGoals.push(g);
    }
  }
} catch (e) {
  console.warn('landing fetch warning:', e.message);
}

const roster = {};
for (const p of (pbp.rosterSpots || [])) {
  const first = p.firstName?.default || '';
  const last = p.lastName?.default || '';
  roster[p.playerId] = {
    playerId: p.playerId,
    name: `${first} ${last}`.trim(),
    last,
    sweater: p.sweaterNumber ?? null,
    pos: p.positionCode || null,
    teamId: p.teamId ?? null,
  };
}

const homeTeamId = pbp.homeTeam?.id;
const awayTeamId = pbp.awayTeam?.id;

// Extract goal plays + find pptReplayUrl from play-by-play or landing
const goalPlays = (pbp.plays || []).filter(p => p.typeDescKey === 'goal');
const goalsOut = [];

for (let i = 0; i < goalPlays.length; i++) {
  const p = goalPlays[i];
  const d = p.details || {};
  const side = d.eventOwnerTeamId === homeTeamId ? 'nyi' : (d.eventOwnerTeamId === awayTeamId ? 'nyr' : null);
  const landMatch = landingGoals[i] || null;
  const rawUrl = p.pptReplayUrl || landMatch?.pptReplayUrl || d.pptReplayUrl || null;
  const fullUrl = rawUrl ? (rawUrl.startsWith('http') ? rawUrl : `https://wsr.nhle.com${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`) : null;

  let status = null;
  let frameCount = 0;
  let sampleKeys = null;
  let sampleFrame = null;
  let frames = null;
  let error = null;

  if (fullUrl) {
    try {
      const r = await fetch(fullUrl, { headers: HEADERS });
      status = r.status;
      if (r.ok) {
        const json = await r.json();
        if (Array.isArray(json)) {
          frameCount = json.length;
          sampleKeys = json[0] ? Object.keys(json[0]) : [];
          sampleFrame = json[0] || null;
          frames = json;
        } else if (json && typeof json === 'object') {
          sampleKeys = Object.keys(json);
          const arrKey = sampleKeys.find(k => Array.isArray(json[k]));
          if (arrKey) {
            frameCount = json[arrKey].length;
            sampleFrame = json[arrKey][0] || null;
          }
          frames = json;
        }
      } else {
        error = `HTTP ${r.status}`;
      }
    } catch (e) {
      error = e.message;
    }
  } else {
    error = 'no pptReplayUrl found';
  }

  goalsOut.push({
    idx: i,
    eventId: p.eventId ?? null,
    period: p.periodDescriptor?.number ?? null,
    periodType: p.periodDescriptor?.periodType || 'REG',
    time: p.timeInPeriod || '',
    situation: p.situationCode || '',
    defendingSide: p.homeTeamDefendingSide || null,
    side,
    scorer: roster[d.scoringPlayerId] || null,
    assist1: roster[d.assist1PlayerId] || null,
    assist2: roster[d.assist2PlayerId] || null,
    goalie: roster[d.goalieInNetId] || null,
    x: d.xCoord ?? null,
    y: d.yCoord ?? null,
    shotType: d.shotType || null,
    pptReplayUrl: fullUrl,
    status,
    frameCount,
    sampleKeys,
    error,
    frames,
  });
  console.log(`Goal ${i} (eventId=${p.eventId}, P${p.periodDescriptor?.number} ${p.timeInPeriod}): url=${fullUrl} status=${status} frames=${frameCount} err=${error || 'none'}`);
}

// Also fetch official shift charts to know exact on-ice skaters for every second
let shiftsCount = 0;
let shiftsByGoal = [];
let shiftsError = null;
const toSec = mmss => {
  if (!mmss || !mmss.includes(':')) return 0;
  const [m, s] = mmss.split(':').map(Number);
  return m * 60 + s;
};
try {
  const sUrl = `https://api.nhle.com/stats/rest/en/shiftcharts?cayenneExp=gameId=${GAME_ID}`;
  const sr = await fetch(sUrl, { headers: HEADERS });
  if (sr.ok) {
    const sj = await sr.json();
    const rows = sj.data || [];
    shiftsCount = rows.length;
    shiftsByGoal = goalsOut.map(g => {
      const gs = toSec(g.time);
      const onIce = rows
        .filter(r => r.period === g.period && r.typeCode === 517 && toSec(r.startTime) < gs && gs <= toSec(r.endTime))
        .map(r => ({
          playerId: r.playerId,
          teamAbbrev: r.teamAbbrev,
          last: r.lastName,
          first: r.firstName,
          sweater: roster[r.playerId]?.sweater ?? null,
          pos: roster[r.playerId]?.pos ?? null,
          start: r.startTime,
          end: r.endTime,
        }));
      return { idx: g.idx, period: g.period, time: g.time, count: onIce.length, onIce };
    });
  } else {
    shiftsError = `HTTP ${sr.status}`;
  }
} catch (e) {
  shiftsError = e.message;
}

fs.mkdirSync('outbox', { recursive: true });
const outFile = path.join('outbox', `nhl-${GAME_ID}-tracking.json`);
const out = {
  fetchedAt: new Date().toISOString(),
  gameId: GAME_ID,
  homeTeam: { id: homeTeamId, abbrev: pbp.homeTeam?.abbrev },
  awayTeam: { id: awayTeamId, abbrev: pbp.awayTeam?.abbrev },
  rosterCount: Object.keys(roster).length,
  shiftsCount,
  shiftsError,
  goalsCount: goalsOut.length,
  trackedGoals: goalsOut.filter(g => g.frameCount > 0).length,
  shiftsByGoal,
  goals: goalsOut,
};
fs.writeFileSync(outFile, JSON.stringify(out));
const bytes = fs.statSync(outFile).size;
console.log(`Wrote ${outFile}: ${bytes} bytes, ${out.trackedGoals}/${out.goalsCount} goals with pptReplay frames, ${shiftsCount} shift rows`);
