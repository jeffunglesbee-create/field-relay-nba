// Read-only fetch: pull real NHL play-by-play (xCoord, yCoord) for NYR @ NYI 2026020582
import fs from 'node:fs';
import path from 'node:path';

const GAME_ID = '2026020582';
const url = `https://api-web.nhle.com/v1/gamecenter/${GAME_ID}/play-by-play`;
const outFile = path.join('outbox', `nhl-${GAME_ID}-coords.json`);

const res = await fetch(url, {
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; field-probe/1.0)',
    'Accept': 'application/json',
  },
});
if (!res.ok) throw new Error(`NHL API HTTP ${res.status}`);
const data = await res.json();

// Build playerId -> { name, sweater, pos, teamId } map from rosterSpots
const roster = {};
for (const p of (data.rosterSpots || [])) {
  const first = p.firstName?.default || '';
  const last = p.lastName?.default || '';
  roster[p.playerId] = {
    name: `${first} ${last}`.trim(),
    last,
    sweater: p.sweaterNumber ?? null,
    pos: p.positionCode || null,
    teamId: p.teamId ?? null,
  };
}

const homeTeamId = data.homeTeam?.id;
const awayTeamId = data.awayTeam?.id;

// Extract all goals + preceding 2 play events with coordinates + all shots-on-goal/missed/blocked
const plays = data.plays || [];
const shotTypes = new Set(['goal', 'shot-on-goal', 'missed-shot', 'blocked-shot']);
const goals = [];
const shots = [];

plays.forEach((p, idx) => {
  const d = p.details || {};
  const isHome = d.eventOwnerTeamId === homeTeamId;
  const side = d.eventOwnerTeamId === homeTeamId ? 'nyi' : (d.eventOwnerTeamId === awayTeamId ? 'nyr' : null);

  if (shotTypes.has(p.typeDescKey) && typeof d.xCoord === 'number' && typeof d.yCoord === 'number') {
    shots.push({
      idx,
      type: p.typeDescKey,
      period: p.periodDescriptor?.number ?? null,
      periodType: p.periodDescriptor?.periodType || 'REG',
      time: p.timeInPeriod || '',
      situation: p.situationCode || '',
      defendingSide: p.homeTeamDefendingSide || null,
      side,
      x: d.xCoord,
      y: d.yCoord,
      shotType: d.shotType || null,
      zone: d.zoneCode || null,
      shooterId: d.scoringPlayerId || d.shootingPlayerId || null,
      shooter: roster[d.scoringPlayerId || d.shootingPlayerId]?.last || null,
    });
  }

  if (p.typeDescKey === 'goal') {
    // Capture up to 3 preceding plays that carry coords in the same period
    const chain = [];
    for (let j = Math.max(0, idx - 5); j < idx; j++) {
      const prev = plays[j];
      const pd = prev.details || {};
      if (prev.periodDescriptor?.number !== p.periodDescriptor?.number) continue;
      if (typeof pd.xCoord === 'number' && typeof pd.yCoord === 'number') {
        chain.push({
          type: prev.typeDescKey,
          time: prev.timeInPeriod,
          side: pd.eventOwnerTeamId === homeTeamId ? 'nyi' : (pd.eventOwnerTeamId === awayTeamId ? 'nyr' : null),
          x: pd.xCoord,
          y: pd.yCoord,
          player: roster[pd.shootingPlayerId || pd.hittingPlayerId || pd.winningPlayerId || pd.playerId]?.last || null,
        });
      }
    }
    goals.push({
      period: p.periodDescriptor?.number ?? null,
      periodType: p.periodDescriptor?.periodType || 'REG',
      time: p.timeInPeriod || '',
      situation: p.situationCode || '',
      defendingSide: p.homeTeamDefendingSide || null,
      side,
      homeScore: d.homeScore ?? null,
      awayScore: d.awayScore ?? null,
      x: d.xCoord ?? null,
      y: d.yCoord ?? null,
      shotType: d.shotType || null,
      zone: d.zoneCode || null,
      scorer: roster[d.scoringPlayerId] || null,
      assist1: roster[d.assist1PlayerId] || null,
      assist2: roster[d.assist2PlayerId] || null,
      goalie: roster[d.goalieInNetId] || null,
      leadIn: chain.slice(-3),
    });
  }
});

const out = {
  fetchedAt: new Date().toISOString(),
  gameId: GAME_ID,
  gameDate: data.gameDate || null,
  venue: data.venue?.default || null,
  homeTeam: { id: homeTeamId, abbrev: data.homeTeam?.abbrev, score: data.homeTeam?.score, sog: data.homeTeam?.sog },
  awayTeam: { id: awayTeamId, abbrev: data.awayTeam?.abbrev, score: data.awayTeam?.score, sog: data.awayTeam?.sog },
  goalsCount: goals.length,
  shotsCount: shots.length,
  goals,
  shots,
};

fs.mkdirSync('outbox', { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`Wrote ${outFile}: ${goals.length} goals, ${shots.length} shots with xCoord/yCoord`);
