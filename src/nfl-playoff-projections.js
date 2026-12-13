// NFL Playoff Projections & Scenarios — Monte Carlo simulator (pull-only)
//
// Pure computation: takes ESPN standings (32 teams, conf/div), full-season
// schedule (weeks 1..18), nflverse team EPA ratings, and optional game locks.
// Implements NFL division and Wild Card tiebreakers (H2H, division, common
// games, conference, SOV, SOS, net points) across N deterministic trials.

export const METHOD_TAG = 'nfl-epa-mc-v1';

// ESPN uses LAR / WSH; nflverse team_epa.json uses LA / WAS.
const EPA_ABBR_ALIAS = {
  LAR: 'LA',
  WSH: 'WAS',
};

export function toEpaAbbr(espnAbbr) {
  return EPA_ABBR_ALIAS[espnAbbr] || espnAbbr;
}

// Deterministic 32-bit PRNG (Mulberry32)
export function createSeededRng(seed = 20261213) {
  let state = (seed >>> 0) || 0x6d2b79f5;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  };
}

// Extract 32 teams with conf/div/current stats from ESPN standings (level=3)
export function parseEspnStandingsTeams(standingsJson) {
  const teams = [];
  const children = standingsJson?.children || [];
  for (const conf of children) {
    const confAbbr = conf.abbreviation || conf.name;
    for (const div of conf.children || []) {
      const divName = div.name || div.abbreviation;
      for (const entry of div.standings?.entries || []) {
        const abbr = entry.team?.abbreviation;
        if (!abbr) continue;
        const statMap = {};
        for (const s of entry.stats || []) {
          statMap[s.name] = s;
        }
        const w = Number(statMap.wins?.value ?? 0);
        const l = Number(statMap.losses?.value ?? 0);
        const t = Number(statMap.ties?.value ?? 0);
        const pf = Number(statMap.pointsFor?.value ?? 0);
        const pa = Number(statMap.pointsAgainst?.value ?? 0);
        const seed = Number(statMap.playoffSeed?.value ?? 0);
        const clincher = statMap.clincher?.displayValue || null;
        teams.push({
          abbr,
          name: entry.team?.displayName || abbr,
          conf: confAbbr,
          div: divName,
          current: {
            w,
            l,
            t,
            pct: Number(statMap.winPercent?.value ?? 0),
            pf,
            pa,
            diff: pf - pa,
            seed,
            clincher,
          },
        });
      }
    }
  }
  return teams;
}

// Normalize ESPN scoreboard events across weeks 1..18 into compact game records
export function parseEspnScheduleGames(weekPayloads) {
  const seen = new Set();
  const games = [];
  for (const payload of weekPayloads) {
    const week = Number(payload?.week?.number ?? 0);
    for (const ev of payload?.events || []) {
      const id = String(ev.id || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const comp = ev.competitions?.[0];
      if (!comp) continue;
      const homeC = comp.competitors?.find((c) => c.homeAway === 'home');
      const awayC = comp.competitors?.find((c) => c.homeAway === 'away');
      if (!homeC || !awayC) continue;
      const home = homeC.team?.abbreviation;
      const away = awayC.team?.abbreviation;
      if (!home || !away) continue;
      const state = ev.status?.type?.state || comp.status?.type?.state || 'pre';
      const homeScore = homeC.score != null ? Number(homeC.score) : null;
      const awayScore = awayC.score != null ? Number(awayC.score) : null;
      let winner = null;
      if (state === 'post') {
        if (homeC.winner === true || (homeScore != null && awayScore != null && homeScore > awayScore)) {
          winner = home;
        } else if (awayC.winner === true || (homeScore != null && awayScore != null && awayScore > homeScore)) {
          winner = away;
        } else if (homeScore != null && awayScore != null && homeScore === awayScore) {
          winner = 'TIE';
        }
      }
      games.push({
        id,
        week,
        start: ev.date || null,
        state,
        home,
        away,
        homeScore,
        awayScore,
        winner,
      });
    }
  }
  return games;
}

// Compute net EPA/play for each team (blending season + recent if available)
export function buildTeamRatings(teams, epaJson, recentEpaJson = null) {
  const epaData = epaJson?.data || {};
  const recentData = recentEpaJson?.data || {};
  const ratings = {};
  for (const t of teams) {
    const key = toEpaAbbr(t.abbr);
    const s = epaData[key];
    const r = recentData[key];
    const seasonNet = s ? (Number(s.offEpaPerPlay || 0) - Number(s.defEpaPerPlay || 0)) : 0;
    const recentNet = r?.recent ? (Number(r.recent.offEpaPerPlay || 0) - Number(r.recent.defEpaPerPlay || 0)) : null;
    // Blend 70% full-season EPA/play + 30% last-4-weeks EPA/play when recent is present
    const netEpa = recentNet != null ? 0.7 * seasonNet + 0.3 * recentNet : seasonNet;
    ratings[t.abbr] = netEpa;
  }
  return ratings;
}

// Convert EPA/play differential to P(home win) with ~2.2 pt home-field advantage
export function gameWinProb(homeAbbr, awayAbbr, ratings) {
  const rH = ratings[homeAbbr] ?? 0;
  const rA = ratings[awayAbbr] ?? 0;
  const expMargin = (rH - rA) * 65 + 2.2;
  const pHome = 1 / (1 + Math.exp(-0.14 * expMargin));
  const pTie = 0.004 * (1 - Math.abs(pHome - 0.5) * 2);
  return {
    pHome: pHome * (1 - pTie),
    pAway: (1 - pHome) * (1 - pTie),
    pTie,
  };
}

// Helper: win% from { w, l, t }
function winPct(w, l, t) {
  const gp = w + l + t;
  return gp > 0 ? (w + 0.5 * t) / gp : 0;
}

// Compute per-team season stats from a list of resolved games (each has home, away, winner)
function buildSeasonRecords(teams, teamMap, resolvedGames) {
  const rec = {};
  for (const t of teams) {
    rec[t.abbr] = {
      abbr: t.abbr,
      conf: t.conf,
      div: t.div,
      w: 0,
      l: 0,
      t: 0,
      divW: 0,
      divL: 0,
      divT: 0,
      confW: 0,
      confL: 0,
      confT: 0,
      h2h: {}, // opp -> { w, l, t }
      opps: [], // list of opponent abbrs played
      beaten: [], // list of opponent abbrs beaten
    };
  }
  for (const g of resolvedGames) {
    const h = rec[g.home];
    const a = rec[g.away];
    if (!h || !a) continue;
    const sameDiv = h.div === a.div;
    const sameConf = h.conf === a.conf;
    h.opps.push(g.away);
    a.opps.push(g.home);
    if (!h.h2h[g.away]) h.h2h[g.away] = { w: 0, l: 0, t: 0 };
    if (!a.h2h[g.home]) a.h2h[g.home] = { w: 0, l: 0, t: 0 };

    if (g.winner === g.home) {
      h.w++; a.l++;
      h.beaten.push(g.away);
      h.h2h[g.away].w++; a.h2h[g.home].l++;
      if (sameDiv) { h.divW++; a.divL++; }
      if (sameConf) { h.confW++; a.confL++; }
    } else if (g.winner === g.away) {
      a.w++; h.l++;
      a.beaten.push(g.home);
      a.h2h[g.home].w++; h.h2h[g.away].l++;
      if (sameDiv) { a.divW++; h.divL++; }
      if (sameConf) { a.confW++; h.confL++; }
    } else {
      h.t++; a.t++;
      h.h2h[g.away].t++; a.h2h[g.home].t++;
      if (sameDiv) { h.divT++; a.divT++; }
      if (sameConf) { h.confT++; a.confT++; }
    }
  }
  for (const abbr of Object.keys(rec)) {
    const r = rec[abbr];
    r.pct = winPct(r.w, r.l, r.t);
    r.divPct = winPct(r.divW, r.divL, r.divT);
    r.confPct = winPct(r.confW, r.confL, r.confT);
  }
  // SOV & SOS
  for (const abbr of Object.keys(rec)) {
    const r = rec[abbr];
    let sovW = 0, sovL = 0, sovT = 0;
    for (const b of r.beaten) {
      const o = rec[b];
      sovW += o.w; sovL += o.l; sovT += o.t;
    }
    r.sov = winPct(sovW, sovL, sovT);
    let sosW = 0, sosL = 0, sosT = 0;
    for (const op of r.opps) {
      const o = rec[op];
      sosW += o.w; sosL += o.l; sosT += o.t;
    }
    r.sos = winPct(sosW, sosL, sosT);
    r.netPts = teamMap[abbr]?.current?.diff ?? 0;
  }
  return rec;
}

// Common-games win% among a group of teams (returns null if < 4 common games)
function commonGamesScores(group, rec) {
  if (group.length < 2) return null;
  const oppSets = group.map((t) => new Set(rec[t].opps));
  const common = [...oppSets[0]].filter((op) => oppSets.every((s) => s.has(op)));
  if (common.length === 0) return null;
  // Count total games played against common opponents
  const commonSet = new Set(common);
  const scores = {};
  for (const t of group) {
    let w = 0, l = 0, tCnt = 0;
    for (const op of rec[t].opps) {
      if (!commonSet.has(op)) continue;
      // Use h2h record against that common opponent
    }
    for (const op of commonSet) {
      const h = rec[t].h2h[op];
      if (h) { w += h.w; l += h.l; tCnt += h.t; }
    }
    if (w + l + tCnt < 4) return null;
    scores[t] = winPct(w, l, tCnt);
  }
  return scores;
}

function pickBestByMetric(group, metricFn) {
  let best = -Infinity;
  let winners = [];
  for (const t of group) {
    const v = metricFn(t);
    if (v > best + 1e-9) {
      best = v;
      winners = [t];
    } else if (Math.abs(v - best) <= 1e-9) {
      winners.push(t);
    }
  }
  return winners;
}

// Break tie among >= 2 teams in the SAME division; returns best single team abbr
function breakDivisionTie(group, rec) {
  if (group.length === 1) return group[0];
  let tied = [...group];

  // 1. Head-to-head among all tied teams
  const h2hWinners = pickBestByMetric(tied, (t) => {
    let w = 0, l = 0, ti = 0;
    for (const other of tied) {
      if (other === t) continue;
      const h = rec[t].h2h[other];
      if (h) { w += h.w; l += h.l; ti += h.t; }
    }
    return winPct(w, l, ti);
  });
  if (h2hWinners.length < tied.length) {
    if (h2hWinners.length === 1) return h2hWinners[0];
    return breakDivisionTie(h2hWinners, rec);
  }

  // 2. Division win%
  const divW = pickBestByMetric(tied, (t) => rec[t].divPct);
  if (divW.length === 1) return divW[0];
  if (divW.length < tied.length) return breakDivisionTie(divW, rec);

  // 3. Common games (min 4)
  const cg = commonGamesScores(tied, rec);
  if (cg) {
    const cgW = pickBestByMetric(tied, (t) => cg[t]);
    if (cgW.length === 1) return cgW[0];
    if (cgW.length < tied.length) return breakDivisionTie(cgW, rec);
  }

  // 4. Conference win%
  const confW = pickBestByMetric(tied, (t) => rec[t].confPct);
  if (confW.length === 1) return confW[0];
  if (confW.length < tied.length) return breakDivisionTie(confW, rec);

  // 5. Strength of victory
  const sovW = pickBestByMetric(tied, (t) => rec[t].sov);
  if (sovW.length === 1) return sovW[0];
  if (sovW.length < tied.length) return breakDivisionTie(sovW, rec);

  // 6. Strength of schedule
  const sosW = pickBestByMetric(tied, (t) => rec[t].sos);
  if (sosW.length === 1) return sosW[0];
  if (sosW.length < tied.length) return breakDivisionTie(sosW, rec);

  // 7. Net points fallback
  const npW = pickBestByMetric(tied, (t) => rec[t].netPts);
  return npW[0];
}

// Break tie among >= 2 teams across divisions (Wild Card / conference seeding)
function breakConferenceTie(group, rec) {
  if (group.length === 1) return group[0];

  // Step 1: reduce each division to its single top team
  const byDiv = {};
  for (const t of group) {
    const d = rec[t].div;
    if (!byDiv[d]) byDiv[d] = [];
    byDiv[d].push(t);
  }
  const survivors = Object.values(byDiv).map((g) => (g.length > 1 ? breakDivisionTie(g, rec) : g[0]));
  if (survivors.length === 1) return survivors[0];

  // Step 2a: Head-to-head
  if (survivors.length === 2) {
    const [a, b] = survivors;
    const h = rec[a].h2h[b];
    if (h && h.w + h.l + h.t > 0) {
      const pa = winPct(h.w, h.l, h.t);
      if (pa > 0.5 + 1e-9) return a;
      if (pa < 0.5 - 1e-9) return b;
    }
  } else {
    // 3+ teams: sweep check (one team beat all others, or lost to all others)
    for (const t of survivors) {
      const others = survivors.filter((o) => o !== t);
      const beatAll = others.every((o) => rec[t].h2h[o] && rec[t].h2h[o].w > 0 && rec[t].h2h[o].l === 0);
      if (beatAll) return t;
    }
  }

  // Step 2b: Conference win%
  const confW = pickBestByMetric(survivors, (t) => rec[t].confPct);
  if (confW.length === 1) return confW[0];
  if (confW.length < survivors.length) return breakConferenceTie(confW, rec);

  // Step 2c: Common games (min 4)
  const cg = commonGamesScores(survivors, rec);
  if (cg) {
    const cgW = pickBestByMetric(survivors, (t) => cg[t]);
    if (cgW.length === 1) return cgW[0];
    if (cgW.length < survivors.length) return breakConferenceTie(cgW, rec);
  }

  // Step 2d: SOV
  const sovW = pickBestByMetric(survivors, (t) => rec[t].sov);
  if (sovW.length === 1) return sovW[0];
  if (sovW.length < survivors.length) return breakConferenceTie(sovW, rec);

  // Step 2e: SOS
  const sosW = pickBestByMetric(survivors, (t) => rec[t].sos);
  if (sosW.length === 1) return sosW[0];
  if (sosW.length < survivors.length) return breakConferenceTie(sosW, rec);

  // Step 2f: Net points fallback
  const npW = pickBestByMetric(survivors, (t) => rec[t].netPts);
  return npW[0];
}

// Rank a list of teams from a conference using breakConferenceTie iteratively
function rankConferencePool(pool, rec, limit = pool.length) {
  const remaining = [...pool];
  const ordered = [];
  while (remaining.length > 0 && ordered.length < limit) {
    const bestPct = Math.max(...remaining.map((t) => rec[t].pct));
    const topGroup = remaining.filter((t) => Math.abs(rec[t].pct - bestPct) <= 1e-9);
    const chosen = topGroup.length === 1 ? topGroup[0] : breakConferenceTie(topGroup, rec);
    ordered.push(chosen);
    remaining.splice(remaining.indexOf(chosen), 1);
  }
  return ordered;
}

// Seed 1..7 for one conference given season records
function seedConference(confTeams, rec) {
  const byDiv = {};
  for (const t of confTeams) {
    if (!byDiv[t.div]) byDiv[t.div] = [];
    byDiv[t.div].push(t.abbr);
  }
  const divWinners = [];
  for (const divGroup of Object.values(byDiv)) {
    const bestPct = Math.max(...divGroup.map((a) => rec[a].pct));
    const top = divGroup.filter((a) => Math.abs(rec[a].pct - bestPct) <= 1e-9);
    divWinners.push(top.length === 1 ? top[0] : breakDivisionTie(top, rec));
  }
  const seeds1to4 = rankConferencePool(divWinners, rec, 4);
  const nonWinners = confTeams.map((t) => t.abbr).filter((a) => !seeds1to4.includes(a));
  const seeds5to7 = rankConferencePool(nonWinners, rec, 3);
  return [...seeds1to4, ...seeds5to7];
}

export function simulateNflSeason({
  teams,
  games,
  ratings,
  locks = {},
  simulations = 2000,
  seed = 20261213,
}) {
  const teamMap = {};
  for (const t of teams) teamMap[t.abbr] = t;

  const afcTeams = teams.filter((t) => t.conf === 'AFC');
  const nfcTeams = teams.filter((t) => t.conf === 'NFC');

  // Partition games into fixed (post or locked) vs simulated
  const fixedGames = [];
  const openGames = [];
  for (const g of games) {
    const lock = locks[g.id];
    if (lock) {
      fixedGames.push({ ...g, winner: lock });
    } else if (g.state === 'post' && g.winner) {
      fixedGames.push(g);
    } else {
      const probs = gameWinProb(g.home, g.away, ratings);
      openGames.push({ ...g, ...probs });
    }
  }

  const acc = {};
  for (const t of teams) {
    acc[t.abbr] = {
      totalWins: 0,
      playoffs: 0,
      division: 0,
      bye: 0,
      seeds: [0, 0, 0, 0, 0, 0, 0],
    };
  }

  const rng = createSeededRng(seed);

  for (let i = 0; i < simulations; i++) {
    const simGames = fixedGames.slice();
    for (const g of openGames) {
      const u = rng();
      let winner;
      if (u < g.pHome) winner = g.home;
      else if (u < g.pHome + g.pAway) winner = g.away;
      else winner = 'TIE';
      simGames.push({ home: g.home, away: g.away, winner });
    }

    const rec = buildSeasonRecords(teams, teamMap, simGames);
    for (const t of teams) {
      acc[t.abbr].totalWins += rec[t.abbr].w + 0.5 * rec[t.abbr].t;
    }

    const afcSeeds = seedConference(afcTeams, rec);
    const nfcSeeds = seedConference(nfcTeams, rec);

    for (const list of [afcSeeds, nfcSeeds]) {
      list.forEach((abbr, idx) => {
        const a = acc[abbr];
        a.playoffs++;
        if (idx < 4) a.division++;
        if (idx === 0) a.bye++;
        a.seeds[idx]++;
      });
    }
  }

  const teamResults = teams.map((t) => {
    const a = acc[t.abbr];
    const playoffProb = a.playoffs / simulations;
    const divisionProb = a.division / simulations;
    const byeProb = a.bye / simulations;
    let status = 'In Hunt';
    if (t.current.clincher === 'z' || t.current.clincher === 'y' || t.current.clincher === 'x' || playoffProb >= 0.9999) {
      status = 'Clinched';
    } else if (t.current.clincher === 'e' || playoffProb <= 0.0001) {
      status = 'Eliminated';
    }
    return {
      abbr: t.abbr,
      name: t.name,
      conf: t.conf,
      div: t.div,
      rating: Number((ratings[t.abbr] ?? 0).toFixed(4)),
      current: t.current,
      projected: {
        avgWins: Number((a.totalWins / simulations).toFixed(2)),
        playoffProb: Number(playoffProb.toFixed(4)),
        divisionProb: Number(divisionProb.toFixed(4)),
        byeProb: Number(byeProb.toFixed(4)),
        seedProbs: a.seeds.map((c) => Number((c / simulations).toFixed(4))),
      },
      status,
    };
  });

  return {
    method: METHOD_TAG,
    simulations,
    openGamesCount: openGames.length,
    locks,
    teams: teamResults,
    openGames: openGames.map((g) => ({
      id: g.id,
      week: g.week,
      start: g.start,
      state: g.state,
      home: g.home,
      away: g.away,
      homeScore: g.homeScore,
      awayScore: g.awayScore,
      pHome: Number(g.pHome.toFixed(4)),
    })),
  };
}

// Compute conditional scenario impact of a specific game on a target team
export function computeGameScenario({
  teams,
  games,
  ratings,
  eventId,
  targetTeam,
  baseLocks = {},
  simulations = 2000,
  seed = 20261213,
}) {
  const game = games.find((g) => g.id === String(eventId));
  if (!game) return { error: `Game ${eventId} not found` };

  const base = simulateNflSeason({ teams, games, ratings, locks: baseLocks, simulations, seed });
  const ifHome = simulateNflSeason({
    teams, games, ratings,
    locks: { ...baseLocks, [game.id]: game.home },
    simulations, seed,
  });
  const ifAway = simulateNflSeason({
    teams, games, ratings,
    locks: { ...baseLocks, [game.id]: game.away },
    simulations, seed,
  });

  const pick = (res) => res.teams.find((t) => t.abbr === targetTeam)?.projected || null;
  const bT = pick(base);
  const hT = pick(ifHome);
  const aT = pick(ifAway);

  return {
    method: METHOD_TAG,
    simulations,
    targetTeam,
    game: { id: game.id, week: game.week, home: game.home, away: game.away, state: game.state },
    baseline: bT,
    ifHomeWins: hT ? {
      winner: game.home,
      ...hT,
      deltaPlayoff: Number((hT.playoffProb - bT.playoffProb).toFixed(4)),
      deltaDivision: Number((hT.divisionProb - bT.divisionProb).toFixed(4)),
    } : null,
    ifAwayWins: aT ? {
      winner: game.away,
      ...aT,
      deltaPlayoff: Number((aT.playoffProb - bT.playoffProb).toFixed(4)),
      deltaDivision: Number((aT.divisionProb - bT.divisionProb).toFixed(4)),
    } : null,
    swingPlayoff: hT && aT ? Number(Math.abs(hT.playoffProb - aT.playoffProb).toFixed(4)) : null,
  };
}
