/**
 * gio-v1.js — Pull-only Game Intelligence Object (field.gio.v1) handler.
 * ADR-002 / Rule F compliant: factual & statistical intelligence only.
 */

const OTA_NETWORKS = ['NBC', 'CBS', 'ABC', 'FOX', 'CW', 'ION', 'UNIVISION', 'TELEMUNDO'];

export function isOtaNetwork(label) {
  const up = String(label || '').toUpperCase().trim();
  return OTA_NETWORKS.some(n => new RegExp(`(^|[^A-Z0-9])${n}([^A-Z0-9]|$)`).test(up));
}

// The ESPN path of a league's summary, `<sport>/<league>`, or null when the league has none. It is the rule handleV2Games' ESPN branch uses to build its scoreboard
// URL (src/index.js, `cfg.espnSport || 'soccer'` beside `cfg.espnLeague`), minus the entries that branch never reaches because they are answered earlier: espnSource
// (atp and wta, tennis; pga, golf). A soccer entry carries `espnLeague` and no `espnSport`, which is why `|| 'soccer'` is the rule and not a lookup: until 2026-12-15 this
// route asked for the summary only where `espnSport` was set (7 of the 31 entries) and served no venue, market or leaders for any soccer game. scripts/check-gio-v1.mjs
// runs this over the 31 real V2_LEAGUES entries and pins the handleV2Games line it copies.
export function espnSummaryPath(cfg) {
  if (!cfg?.espnLeague || cfg.espnSource) return null;
  return `${cfg.espnSport || 'soccer'}/${cfg.espnLeague}`;
}

export function mlToProb(ml) {
  const n = Number(ml);
  if (!Number.isFinite(n) || n === 0) return null;
  return n < 0 ? (-n) / (-n + 100) : 100 / (n + 100);
}

// A three-way market carries a draw price at `drawOdds.moneyLine`: present in 15 of 15 soccer events across 15 competitions, absent in the NBA and NHL events (probed 2026-12-15,
// outbox/espn-summary-gio-fields-20261215T170705Z.* in field-laboratory); `drawMoneyLine` was present in 0 of 15. The draw share is read from the price, not from a list of
// sports: the list this replaced had 11 keys and left out eflchamp, eflone, efltwo and efltrophy, whose published draw price would have been dropped and the three-way market
// served as a two-way probability that sums to 1.
export function computeImpliedWinProb(pickcenter) {
  if (!pickcenter) return null;
  const awayRaw = mlToProb(pickcenter.awayTeamOdds?.moneyLine);
  const homeRaw = mlToProb(pickcenter.homeTeamOdds?.moneyLine);
  if (awayRaw == null || homeRaw == null) return null;
  const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);
  const total = awayRaw + homeRaw + (drawRaw ?? 0);
  if (total <= 0) return null;
  const round3 = v => Math.round((v / total) * 1000) / 1000;
  return {
    away: round3(awayRaw),
    home: round3(homeRaw),
    draw: drawRaw != null ? round3(drawRaw) : null,
  };
}

function extractLeaders(summaryResp) {
  const groups = Array.isArray(summaryResp?.leaders) ? summaryResp.leaders : [];
  const out = [];
  for (const teamGroup of groups) {
    const teamAbbr = teamGroup?.team?.abbreviation || null;
    for (const cat of (teamGroup?.leaders || [])) {
      const top = cat?.leaders?.[0];
      if (!top) continue;
      out.push({
        category: cat.name || cat.displayName || 'stat',
        player: top.athlete?.displayName || top.athlete?.shortName || null,
        teamAbbr,
        displayValue: top.displayValue ?? null,
      });
    }
  }
  return out.slice(0, 6);
}

// ESPN's summary carries an `injuries` list for some sports (nba, nfl, nhl: probed 2026-12-15) and none for others (soccer: 0 of 15 competitions; two CFB games). A list that is
// absent says nothing about injuries, so it is null, not {away: 0, home: 0}; a list that is present and has no entry for a team is 0 for that team. Until 2026-12-15 this
// returned 0/0 whenever the summary was absent, which is every NHL and soccer game the route served (20 of 20 summary-unavailable cells of the breadth sweep).
function extractInjuriesCount(summaryResp, awayId, homeId) {
  if (!Array.isArray(summaryResp?.injuries)) return null;
  const groups = summaryResp.injuries;
  let away = 0;
  let home = 0;
  for (const g of groups) {
    const tid = String(g?.team?.id || '');
    const cnt = Array.isArray(g?.injuries) ? g.injuries.length : 0;
    if (awayId && tid === String(awayId)) away += cnt;
    else if (homeId && tid === String(homeId)) home += cnt;
  }
  return { away, home };
}

export function assembleGioV1({
  slateGame,
  contextRow = null,
  briefRow = null,
  summaryResp = null,
  slateOk = Boolean(slateGame),
  contextOk = true,
  summaryOk = summaryResp !== null,
  assembledAt = new Date().toISOString(),
}) {
  const g = slateGame || {};
  const venueInfo = summaryResp?.gameInfo?.venue || null;
  const pc = Array.isArray(summaryResp?.pickcenter) ? summaryResp.pickcenter[0] : null;
  const streams = Array.isArray(g.streams) ? g.streams : [];
  const awayId = contextRow?.away_team_id ?? pc?.awayTeamOdds?.teamId ?? null;
  const homeId = contextRow?.home_team_id ?? pc?.homeTeamOdds?.teamId ?? null;

  // `brief` is the text of one STORED brief, and `briefType` is that brief's `brief_type` (game_brief, game_recap, night_owl, pre_game, game_live, ...), so a reader can tell
  // what it is reading. The game row's `note` is NOT a brief and is not used for one: in ARCHIVE_DB it is an event or venue label (measured 2026-12-15: NBA 72 of 457 rows,
  // 14 to 23 characters; CFB 'Frisco Football Classic'; golf 'Rico Hoey -14'), so as a fallback it put a label in `brief` with nothing to say it was one.
  const brief = briefRow?.brief_text || null;
  const briefType = brief ? (briefRow.brief_type || null) : null;
  const seasonSeriesSummary = Array.isArray(summaryResp?.seasonseries) && summaryResp.seasonseries[0]?.summary
    ? summaryResp.seasonseries[0].summary
    : null;

  const contextSource = !contextOk
    ? 'unavailable'
    : (contextRow ? 'ok' : 'not_archived');

  return {
    schema: 'field.gio.v1',
    id: g.id || (g.espnEventId ? `espn:${g.espnEventId}` : null),
    archiveId: contextRow?.id || null,
    espnEventId: g.espnEventId || null,
    sport: g.sport || null,
    league: g.league || null,
    state: g.state || null,
    start: g.start || contextRow?.start_time || null,
    venue: {
      name: venueInfo?.fullName || g.venue || contextRow?.venue || null,
      city: venueInfo?.address?.city || null,
      state: venueInfo?.address?.state || null,
      // `grass` is the playing SURFACE (false: artificial turf, a court, a rink), not a roof: ESPN's summary venue has no roof key (keys id, guid, fullName, address, grass, images;
      // probed 2026-12-15 on 4 football events), so a turf football stadium reads true here. A venue with no `grass` key (soccer: 0 of 15 competitions carry it) says nothing, so
      // it is null, not false (outdoor). Whether `indoor` should be served for football at all is an open owner decision (docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md).
      indoor: typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null,
    },
    broadcast: {
      streams,
      hasOta: streams.some(s => isOtaNetwork(s?.label)),
    },
    competitors: {
      away: {
        name: g.away?.name || contextRow?.away || null,
        abbr: g.away?.abbr || null,
        score: g.away?.score ?? contextRow?.away_score ?? null,
        linescores: g.linescores?.away || null,
      },
      home: {
        name: g.home?.name || contextRow?.home || null,
        abbr: g.home?.abbr || null,
        score: g.home?.score ?? contextRow?.home_score ?? null,
        linescores: g.linescores?.home || null,
      },
    },
    market: pc ? {
      provider: pc.provider?.name || null,
      details: pc.details || null,
      overUnder: pc.overUnder ?? null,
      moneyline: {
        away: pc.awayTeamOdds?.moneyLine ?? null,
        home: pc.homeTeamOdds?.moneyLine ?? null,
      },
      impliedWinProb: computeImpliedWinProb(pc),
    } : null,
    leaders: extractLeaders(summaryResp),
    context: {
      brief,
      briefType,
      injuriesCount: extractInjuriesCount(summaryResp, awayId, homeId),
      seasonSeriesSummary,
    },
    provenance: {
      assembledAt,
      sources: {
        slate: slateOk ? 'ok' : 'unavailable',
        context: contextSource,
        summary: summaryOk ? 'ok' : 'unavailable',
      },
    },
  };
}

export async function handleV2GioRoute({ url, env, ctx, request, v2Leagues, espnBase, handleV2Games, findBriefs, corsHeaders }) {
  const sportParam = url.searchParams.get('sport');
  const date = url.searchParams.get('date');
  const event = url.searchParams.get('event');

  if (!sportParam || !date || !event) {
    return new Response(JSON.stringify({ ok: false, error: 'missing required params: sport, date, event' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  const sport = sportParam.toLowerCase();

  const v2Url = new URL(url.toString());
  v2Url.pathname = '/v2/games';
  v2Url.search = `?sport=${encodeURIComponent(sport)}&date=${encodeURIComponent(date)}`;
  const slateRes = await handleV2Games(v2Url, env, ctx, request);
  if (!slateRes.ok) {
    return new Response(JSON.stringify({ ok: false, error: `upstream v2/games ${slateRes.status}`, sport, date, event }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const slateJson = await slateRes.json();
  const slateGame = (slateJson.games || []).find(
    g => g.espnEventId === event || g.id === event || g.id === `espn:${event}`
  );
  if (!slateGame) {
    return new Response(JSON.stringify({ ok: false, error: 'game not found on slate', sport, date, event }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let contextRow = null;
  let briefRow = null;
  let contextOk = true;
  if (env.ARCHIVE_DB && slateGame.espnEventId) {
    try {
      contextRow = await env.ARCHIVE_DB.prepare(
        'SELECT id, sport, league, date, home, away, home_score, away_score, venue, note, start_time, away_team_id, home_team_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1'
      ).bind(String(slateGame.espnEventId)).first();
      // The briefs of the game, the way GET /context/game/{id} reads them (findBriefs: game_id match or an id that embeds the event id, newest created_at first), so the two
      // routes cannot disagree about which brief a game has. This was `SELECT brief_text FROM briefs WHERE game_id = ? ORDER BY updated_at DESC LIMIT 1`, which for event
      // 401910098 can see only the three rows whose game_id is the bare event id and took the one updated last, a game_live brief of a FINAL game, while /context/game
      // served the game_brief (D1 read 2026-12-15; outbox/cc-session-2026-12-15-relay-gio-route.md in field-laboratory).
      const found = await findBriefs(env, String(slateGame.espnEventId));
      briefRow = found?.gameBriefs?.[0] ?? null;
    } catch {
      contextOk = false;
    }
  }

  let summaryResp = null;
  let summaryOk = false;
  // espnBase is the relay's ESPN_API_BASE, passed in so that this route follows the one constant that moves when ESPN's host flips (index.js, flipped twice in 2026).
  const summaryPath = espnSummaryPath(v2Leagues?.[sport]);
  if (summaryPath && espnBase && slateGame.espnEventId) {
    const sumUrl = `${espnBase}/sports/${summaryPath}/summary?event=${encodeURIComponent(slateGame.espnEventId)}`;
    try {
      const r = await fetch(sumUrl, { cf: { cacheEverything: true, cacheTtl: slateGame.state === 'live' ? 30 : 300 } });
      summaryOk = r.ok;
      if (r.ok) summaryResp = await r.json();
    } catch {
      summaryOk = false;
    }
  }

  const gio = assembleGioV1({
    slateGame,
    contextRow,
    briefRow,
    summaryResp,
    slateOk: true,
    contextOk,
    summaryOk,
  });

  const ttl = slateGame.state === 'live' ? 30 : 300;
  return new Response(JSON.stringify(gio), {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${ttl}`,
    },
  });
}
