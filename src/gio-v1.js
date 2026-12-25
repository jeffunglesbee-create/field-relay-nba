/**
 * gio-v1.js — Pull-only Game Intelligence Object (field.gio.v1) handler.
 * ADR-002 / Rule F compliant: factual & statistical intelligence only.
 */

import { fold, loadNhlDateRows, resolveNhlTwins } from './gio-identity.js';
import { fetchNhlNative, NHL_NATIVE_TERRITORY } from './gio-nhl.js';
import { bsdVenueNeeded, fetchBsdVenue, fetchBsdLineups, fetchBsdIncidents } from './gio-bsd.js';
import { scoreboardFacts, fetchedAtOf } from './game-facts.js';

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

// ESPN's summary path for an NHL game. V2_LEAGUES has no espnLeague for the NHL (its slate is NHLE's), so espnSummaryPath is null for it, and this is used only for a game whose
// ESPN id the archive twin lookup resolved. Probed 2026-12-15 (outbox/fixture-espn-nhl-summary-20261215T181945Z.json): `hockey/nhl/summary?event=<id>` answered 200 for 3 of 3
// events (two finals, one not started) with gameInfo.venue, pickcenter, leaders, injuries and seasonseries.
export const NHL_ESPN_SUMMARY_PATH = 'hockey/nhl';

// The sports for which a GIO may say a game is INDOOR. ESPN's summary venue carries `grass` (the playing SURFACE) and no roof key, so `grass: false` is read as indoor only where a
// non-grass surface implies a building: a basketball court. It is not read as indoor for football: artificial turf says nothing about a roof (probed 2026-12-15 on
// the deployed route: Cramton Bowl, Mercedes-Benz Stadium and SoFi all read `true`, and a turf stadium can be open to the sky), and baseball and soccer carry no usable flag. Owner
// decision 2026-12-16, "Keep for basketball and hockey" (docs/CC-CMD-2026-12-14-v2-gio-route.md, section 12; it was the open `venue.indoor` item of section 8).
// HOCKEY WAS TAKEN OUT OF THIS LIST on 2026-12-17: temporary rinks are built for outdoor games, so a rink says nothing about a roof either (owner: "Temporary rinks are built for outdoor
// games, so they can both be played on ice and be outdoors"). Measured the same day (lab run 49945087546, outbox/espn-summary-gio-fields-20261217T005032Z.txt): ESPN's summary says
// `grass: false` for the 2026 Winter Classic, the 2026 Stadium Series and the 2026-12-31 Winter Classic at Rice-Eccles Stadium, all played outdoors or in a stadium, so the old rule
// served `indoor: true` for an open-air stadium. Basketball is left as it was: no outdoor basketball game has been read, and that is the same inference, recorded, not decided.
export const INDOOR_SURFACE_FAMILIES = ['basketball'];

// The sports whose `indoor` comes from a ROOF flag, not from the surface: ESPN's SCOREBOARD venue carries `indoor` (a boolean: keys id, fullName, address, indoor; measured 2026-12-17 on 4
// events: an arena true, loanDepot park true, Raymond James Stadium false, Rice-Eccles Stadium false), and ESPN's summary venue does not (keys id, guid, fullName, address, grass, images).
// The NHL's own documents carry no flag either (src/gio-nhl.js). The flag is the VENUE's, not the game's: it says whether the building is enclosed, not how a game in it was staged.
// ESPN dates its scoreboard by the Eastern date, which is the slate's `date` (the three outdoor games of 2026-01-02, 2026-02-01 and 2026-12-31 each sat on the board of that date).
export const INDOOR_ROOF_FAMILIES = ['hockey'];

// The sports whose period scores are read off ESPN's scoreboard when neither the slate nor the NHL gave them (step 3): the slate's NFL and college football boards carry none.
export const LINESCORE_BOARD_FAMILIES = ['football'];

// The event `espnEventId` on an ESPN scoreboard body, or null. Pure.
export function findScoreboardEvent(board, espnEventId) {
  const events = Array.isArray(board?.events) ? board.events : [];
  return events.find(e => e?.id != null && String(e.id) === String(espnEventId)) ?? null;
}

// The venue's own roof flag on one scoreboard event: a boolean or null (no `indoor` key, or not a boolean: nothing is inferred from the other keys). Pure.
function indoorFlagOf(event) {
  const venue = Array.isArray(event?.competitions) ? event.competitions[0]?.venue : null;
  return typeof venue?.indoor === 'boolean' ? venue.indoor : null;
}

// `found` says whether the event is on the board at all. Pure.
export function extractScoreboardRoof(board, espnEventId) {
  const ev = findScoreboardEvent(board, espnEventId);
  return { found: ev !== null, indoor: ev === null ? null : indoorFlagOf(ev) };
}

// ONE ESPN scoreboard read for one game: `${espnBase}/sports/${path}/scoreboard?dates=YYYYMMDD[&query]`, returning the game's own event. It serves two things: the facts the game line
// holds (scoreboardFacts, src/game-facts.js) and, for hockey, the venue's roof flag. `query` is the league's V2_LEAGUES `espnQuery`, so that the URL is the one handleV2Games reads
// (cbb's default board is a featured subset without it). `cf` is the caller's: the slate's own options where the slate reads this board, so the two share one cache key.
// Never throws: a refusal (http_<status>), a read that did not complete or a body that is not JSON (unreadable), a board without the event (event_absent) and a date that is not
// YYYY-MM-DD (bad_date) are each `ok: false` with the reason and no event.
export async function fetchEspnScoreboardEvent({ espnBase, path, query = null, date, espnEventId, cf, fetchFn = fetch }) {
  const refused = reason => ({ asked: true, ok: false, event: null, reason });
  const ymd = String(date || '').replace(/-/g, '');
  if (!/^\d{8}$/.test(ymd)) return refused('bad_date');
  const url = `${espnBase}/sports/${path}/scoreboard?dates=${ymd}${query ? `&${query}` : ''}`;
  try {
    const r = await fetchFn(url, { cf: typeof cf === 'function' ? cf(url) : cf });
    if (!r.ok) return refused(`http_${r.status}`);
    const event = findScoreboardEvent(await r.json(), espnEventId);
    return event ? { asked: true, ok: true, event, reason: null, fetchedAt: fetchedAtOf(r) } : refused('event_absent');
  } catch {
    return refused('unreadable');
  }
}

// The roof flag of one scoreboard read: { asked, ok, indoor, reason }. A venue without the flag is `no_flag`, and `indoor` is null whenever ok is false (fail closed).
export function roofOfRead(read) {
  if (!read.ok) return { asked: true, ok: false, indoor: null, reason: read.reason };
  const indoor = indoorFlagOf(read.event);
  return indoor === null ? { asked: true, ok: false, indoor: null, reason: 'no_flag' } : { asked: true, ok: true, indoor, reason: null };
}

// The facts of one scoreboard read: { asked, facts }. `facts` is null when the read failed, when the event is not a two-team event and when the reader throws on it: a
// scoreboard shape nobody has seen must cost these fields, not the whole GIO.
export function boardOfRead(read) {
  if (!read.ok) return { asked: true, facts: null };
  try {
    return { asked: true, facts: scoreboardFacts(read.event), fetchedAt: read.fetchedAt ?? null };
  } catch {
    return { asked: true, facts: null };
  }
}

// The sport family of a V2_LEAGUES entry, for the one question above: ESPN's own sport segment where the entry has one (basketball: nba, wnba, cbb), 'hockey' for the NHL (its slate is
// NHLE's, so the entry has `nhleSource` and no `espnSport`), and null for everything else, including every soccer entry (it carries `espnLeague` and no `espnSport`). Null means "no
// decision to serve indoor", which is the fail-closed answer: an entry nobody classified never says a game is indoor.
export function sportFamilyOf(cfg) {
  if (typeof cfg?.espnSport === 'string') return cfg.espnSport;
  if (cfg?.nhleSource === true) return 'hockey';
  return null;
}

// A value counts as present when it is not null, undefined, an empty string or an empty list. firstPresent walks the sources in the order given (the preferred source first) and
// returns the first present value with the NAME of the source it came from; a source that has nothing never replaces one that has.
const present = v => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
function firstPresent(candidates) {
  for (const [source, value] of candidates) if (present(value)) return { value, source };
  return { value: null, source: null };
}

// The facts reader passes a probable's wins, losses and ERA through as ESPN sent them (undefined when not sent) and gives '' for a short name ESPN did not send. A GIO field that
// is absent is null, never undefined or ''.
const orNull = v => (v === undefined || v === '' ? null : v);

// `situation` is served in the keys its sport reads and no other sport's. Every sport not listed (soccer, basketball, hockey) serves the last play only.
const SITUATION_KEYS = {
  football: ['downDistanceText', 'down', 'distance', 'isRedZone', 'lastPlay'],
  baseball: ['outs', 'balls', 'strikes', 'onFirst', 'onSecond', 'onThird', 'lastPlay'],
};
const allNull = o => Object.values(o).every(v => v === null);

// The live facts of one scoreboard event, as the GIO serves them (step 2b). Each follows the line's own rule (src/game-line.js): a situation is read only while the game is in
// play, and goals and red cards only once it has started. A list ESPN sent empty stays an empty list: nothing happened. An object with no value in it is null.
function boardLive(facts, sportFamily) {
  if (!facts) return { status: null, situation: null, scoring: null, scoreboard: null };
  const status = { detail: facts.status, clock: facts.clock, period: facts.period };
  let situation = null;
  if (facts.state === 'in' && facts.situation) {
    const kept = Object.fromEntries((SITUATION_KEYS[sportFamily] ?? ['lastPlay']).map(k => [k, facts.situation[k] ?? null]));
    if (!allNull(kept)) situation = kept;
  }
  const scoring = facts.state !== 'pre' ? facts.scoring : null;
  const scoreboard = {
    series: facts.series,
    odds: facts.odds && !allNull(facts.odds) ? facts.odds : null,
    indoor: typeof facts.venue.indoor === 'boolean' ? facts.venue.indoor : null,
    broadcast: facts.broadcast,
  };
  return { status: allNull(status) ? null : status, situation, scoring, scoreboard: allNull(scoreboard) ? null : scoreboard };
}

// One side's facts from the scoreboard, as the GIO serves them. `records` is null when the event carries no record of any of the four kinds; `probable` is null without a named starter.
// `teamLeaders` is the scoreboard's own list for that side (at most three), labelled by the game's state as the line labels it; it is not `leaders[]`, which comes from another feed.
function boardSide(team, state = null) {
  const rec = team?.records ?? null;
  const records = rec && Object.values(rec).some(v => present(v))
    ? { total: orNull(rec.total), home: orNull(rec.home), road: orNull(rec.road), conference: orNull(rec.conference) }
    : null;
  const p = team?.probable ?? null;
  const window = state === 'pre' ? 'season' : (state ? 'game' : null);
  const teamLeaders = team?.leaders?.length ? team.leaders.map(l => ({ category: orNull(l.cat), player: l.player, displayValue: l.value, window })) : null;
  return {
    shortName: orNull(team?.shortName ?? null),
    shootoutScore: team?.shootoutScore ?? null,
    rank: team?.rank ?? null,
    records,
    probable: p ? { player: p.player, wins: orNull(p.wins), losses: orNull(p.losses), era: orNull(p.era) } : null,
    teamLeaders,
  };
}

// One side's period scores off the scoreboard, as numbers, one per period played. An entry that is not a number is null in its place, and a list with no number in it is null.
function boardLinescores(side) {
  const lines = (side?.linescores ?? []).map(v => (present(v) && Number.isFinite(Number(v)) ? Number(v) : null));
  return lines.some(v => v !== null) ? lines : null;
}

// The newest of the briefs found under every id the game is keyed by. Ties keep the first, so one list in findBriefs' own order (newest first) yields its first.
function newestBrief(rows) {
  let best = null;
  for (const r of rows) if (!best || String(r?.created_at ?? '') > String(best.created_at ?? '')) best = r;
  return best;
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

// Baseball's box score is grouped (batting, pitching, fielding), about 170 figures a side, much of it bookkeeping, ratings and fields ESPN never fills. Served are the ones named here (owner, 2026-12-24:
// basics first, advanced metrics available but hidden at first): the basics in box-score order, then the advanced ones. Read over 80 team box scores that day.
const BASEBALL_BASIC = {
  batting: ['atBats', 'runs', 'hits', 'doubles', 'triples', 'homeRuns', 'RBIs', 'walks', 'strikeouts', 'stolenBases', 'runnersLeftOnBase'],
  pitching: ['innings', 'hits', 'runs', 'earnedRuns', 'walks', 'strikeouts', 'homeRuns', 'pitches', 'strikes'],
  fielding: ['errors'],
};
const BASEBALL_ADVANCED = {
  batting: ['avg', 'onBasePct', 'slugAvg', 'OPS', 'isolatedPower', 'secondaryAvg', 'totalBases', 'extraBaseHits', 'plateAppearances', 'pitchesPerPlateAppearance', 'walkToStrikeoutRatio', 'hitByPitch', 'intentionalWalks', 'sacFlies', 'sacHits', 'GIDPs', 'caughtStealing'],
  pitching: ['ERA', 'WHIP', 'strikeoutsPerNineInnings', 'strikeoutToWalkRatio', 'opponentAvg', 'opponentOnBasePct', 'opponentSlugAvg', 'opponentOPS', 'battersFaced', 'pitchesPerInning', 'inheritedRunners', 'inheritedRunnersScored', 'wildPitches', 'battersHit', 'holds', 'saves', 'blownSaves'],
  fielding: ['assists', 'putouts', 'doublePlays', 'passedBalls'],
};
// ESPN sends 0 for a ratio with nothing to divide by (no walks, no innings yet), which is not a measurement. Each ratio names the figure of its group that must be above zero.
const BASEBALL_DIVISOR = {
  batting: { avg: 'atBats', slugAvg: 'atBats', isolatedPower: 'atBats', secondaryAvg: 'atBats', OPS: 'atBats', onBasePct: 'plateAppearances', pitchesPerPlateAppearance: 'plateAppearances', walkToStrikeoutRatio: 'strikeouts' },
  pitching: { ERA: 'thirdInnings', WHIP: 'thirdInnings', strikeoutsPerNineInnings: 'thirdInnings', pitchesPerInning: 'thirdInnings', strikeoutToWalkRatio: 'walks', opponentAvg: 'atBats', opponentSlugAvg: 'atBats', opponentOPS: 'atBats', opponentOnBasePct: 'battersFaced' },
};
const sentValue = s => typeof s?.name === 'string' && typeof s?.displayValue === 'string' && s.displayValue !== '';

function baseballFigures(sent) {
  const picked = [];
  for (const [tier, advanced] of [[BASEBALL_BASIC, false], [BASEBALL_ADVANCED, true]]) {
    for (const [group, names] of Object.entries(tier)) {
      const figures = sent.find(g => g?.name === group)?.stats || [];
      const figure = name => figures.find(s => s?.name === name);
      for (const name of names) {
        const s = figure(name);
        const divisor = BASEBALL_DIVISOR[group]?.[name];
        if (!sentValue(s) || (divisor && !(Number(figure(divisor)?.displayValue) > 0))) continue;
        picked.push({ name, label: s.displayName || null, value: s.displayValue, group, advanced });
      }
    }
  }
  return picked;
}

// Team figures from the summary's box score (step 6, 2026-12-24): per side, ESPN's names, labels, order and value strings as sent. Only for a game the summary itself says is in play or completed: before
// the start the same list holds season figures (NBA 12, NHL 11, college football 8, soccer 4), which would read as this game's. Baseball's list is grouped (a name with a `stats` list): its figures also
// carry their group and whether they are advanced. A grouped list holding none of baseball's figures serves nothing and the group says so.
export function extractTeamStatistics(summaryResp) {
  const type = summaryResp?.header?.competitions?.[0]?.status?.type;
  const started = type?.state === 'in' || (type?.state === 'post' && type?.completed === true);
  const sides = { away: null, home: null };
  let grouped = false;
  for (const t of started ? (summaryResp?.boxscore?.teams || []) : []) {
    if (t?.homeAway !== 'away' && t?.homeAway !== 'home') continue;
    const sent = Array.isArray(t.statistics) ? t.statistics : [];
    const isGrouped = sent.some(s => Array.isArray(s?.stats));
    if (isGrouped) grouped = true;
    const out = isGrouped ? baseballFigures(sent) : sent.filter(sentValue).map(s => ({ name: s.name, label: s.label || null, value: s.displayValue }));
    if (out.length) sides[t.homeAway] = out;
  }
  return { sides, grouped, notStarted: Boolean(type) && !started };
}

// Every category the summary lists, per side, in ESPN's order. No cap (2026-12-24): a cap of six dropped categories for football and soccer.
function extractLeaders(summaryResp, leaderWindow = null) {
  const groups = Array.isArray(summaryResp?.leaders) ? summaryResp.leaders : [];
  const out = [];
  for (const teamGroup of groups) {
    const teamAbbr = teamGroup?.team?.abbreviation || null;
    for (const cat of (teamGroup?.leaders || [])) {
      const top = cat?.leaders?.[0];
      if (!top) continue;
      out.push({
        category: cat.name || cat.displayName || 'stat',
        // The words a reader sees ("Passing Yards"), ESPN's own; `category` is its key. null when ESPN sent neither.
        label: cat.shortDisplayName || cat.displayName || null,
        player: top.athlete?.displayName || top.athlete?.shortName || null,
        teamAbbr,
        displayValue: top.displayValue ?? null,
        window: leaderWindow,
      });
    }
  }
  return out;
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
  // nativeNhl: the NHL adapter's answer (src/gio-nhl.js), null when it was not asked. identity: how the ESPN event id was obtained. summaryAttempted / briefAttempted: whether
  // ESPN's summary / the archive's briefs were asked at all, which is what separates `unavailable` from `not_attempted` in provenance.groups.
  nativeNhl = null,
  identity = null,
  summaryAttempted = summaryResp !== null,
  briefAttempted = contextRow !== null,
  // bsdVenue: the BSD adapter's answer (src/gio-bsd.js), null when BSD was not asked (it is asked only for a soccer game whose archive row stores a BSD id and whose venue name or city no
  // other source supplied). identity.bsd says how the BSD id was obtained, identity.bsdEventId what it is.
  bsdVenue = null,
  // bsdLineups: the BSD adapter's answer about who is unavailable (src/gio-bsd.js, fetchBsdLineups), null when it was not asked (it is asked for every soccer game whose archive row stores a BSD
  // id). Its names, reasons and per-side injury and suspension counts are the only ones the GIO has for soccer: ESPN's soccer summary carries no injuries list (0 of 15 competitions, 2026-12-15).
  bsdLineups = null,
  // bsdIncidents: the BSD adapter's goals, cards and shootout (src/gio-bsd.js, fetchBsdIncidents), null when it was not asked: it is asked only when ESPN's scoreboard supplied no scoring.
  bsdIncidents = null,
  // sportFamily: sportFamilyOf(the league's V2_LEAGUES entry). Only INDOOR_SURFACE_FAMILIES (from the surface) and INDOOR_ROOF_FAMILIES (from `roof`) get an `indoor`; a caller that passes
  // nothing gets null for it (fail closed).
  sportFamily = null,
  // roof: roofOfRead's answer ({ asked, ok, indoor, reason }), null when the scoreboard was not asked for a roof flag (only a hockey game with an ESPN id is).
  roof = null,
  // board: boardOfRead's answer ({ asked, facts }), null when ESPN's scoreboard was not asked (no ESPN id, or a league ESPN's summary path does not cover). `facts` is
  // scoreboardFacts' object, the same one src/game-line.js writes its line from, so what is served here and what the line says cannot differ.
  board = null,
}) {
  const g = slateGame || {};
  const nat = nativeNhl;
  const ident = identity || { espn: g.espnEventId ? 'slate' : 'not_attempted', espnEventId: g.espnEventId || null, nhleGameId: g.nhleGameId != null ? String(g.nhleGameId) : null, bsd: 'not_attempted', bsdEventId: null };
  const venueInfo = summaryResp?.gameInfo?.venue || null;
  const pc = Array.isArray(summaryResp?.pickcenter) ? summaryResp.pickcenter[0] : null;
  const streamPick = firstPresent([['slate', Array.isArray(g.streams) ? g.streams : null], ['nhl_native', nat?.streams]]);
  const streams = streamPick.value ?? [];
  const awayId = contextRow?.away_team_id ?? pc?.awayTeamOdds?.teamId ?? null;
  const homeId = contextRow?.home_team_id ?? pc?.homeTeamOdds?.teamId ?? null;

  // `brief` is the text of one STORED brief, and `briefType` is that brief's `brief_type` (game_brief, game_recap, night_owl, pre_game, game_live, ...), so a reader can tell
  // what it is reading. The game row's `note` is NOT a brief and is not used for one: in ARCHIVE_DB it is an event or venue label (measured 2026-12-15: NBA 72 of 457 rows,
  // 14 to 23 characters; CFB 'Frisco Football Classic'; golf 'Rico Hoey -14'), so as a fallback it put a label in `brief` with nothing to say it was one.
  const brief = briefRow?.brief_text || null;
  const briefType = brief ? (briefRow.brief_type || null) : null;
  const seriesPick = firstPresent([
    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],
    ['nhl_native', nat?.seasonSeriesSummary],
  ]);
  const seasonSeriesSummary = seriesPick.value;

  // Field-group provenance (2026-12-15, the source-resilience handoff). One record per group: `state` and the `source` of the value.
  //   ok             a value is present; `source` names where it came from (espn_summary, nhl_native, slate, archive)
  //   unavailable    no value, and a source that could carry it was asked (or is the slate) and did not supply it
  //   not_applicable no value, and the game's state means none can exist (a game that has not started has no period scores)
  //   not_attempted  no value, and the source that could carry it was not asked (ESPN's summary needs an ESPN id; the archive needs an id to look up)
  // Every number in the object is a number a source sent: an absent one is null here and `unavailable` there, never 0.
  const asked = summaryAttempted || nat !== null;
  const venueName = firstPresent([['espn_summary', venueInfo?.fullName], ['slate', g.venue], ['nhl_native', nat?.venue?.name], ['archive', contextRow?.venue], ['bsd', bsdVenue?.venue?.name]]);
  const venueCity = firstPresent([['espn_summary', venueInfo?.address?.city], ['nhl_native', nat?.venue?.city], ['bsd', bsdVenue?.venue?.city]]);
  const nameConflict = present(venueInfo?.fullName) && present(nat?.venue?.name) && fold(venueInfo.fullName) !== fold(nat.venue.name)
    ? { espn_summary: venueInfo.fullName, nhl_native: nat.venue.name } : null;
  // BSD ranks last, so when it was asked and named the venue differently from the source that won, the GIO keeps the winner's name and records what BSD said (never a silent overwrite).
  const bsdName = bsdVenue?.venue?.name;
  const bsdConflict = present(bsdName) && present(venueName.value) && venueName.source !== 'bsd' && fold(venueName.value) !== fold(bsdName)
    ? { [venueName.source]: venueName.value, bsd: bsdName } : null;
  const leaderWindow = g.state === 'pre' ? 'season' : (g.state ? 'game' : null);
  const natLeadersWithWindow = Array.isArray(nat?.leaders)
    ? nat.leaders.map(l => ({ ...l, window: leaderWindow }))
    : nat?.leaders;
  const leadersPick = firstPresent([['espn_summary', extractLeaders(summaryResp, leaderWindow)], ['nhl_native', natLeadersWithWindow]]);
  // Who is unavailable. BSD's list ranks first because it is the only source with names, reasons and suspensions, and it serves only when it holds at least one entry (an empty list cannot be told from
  // "not reported", so it is null and not 0 and 0); ESPN's count is the answer when BSD gave none, and the names and suspensions then stay null. ESPN's soccer summary has no injuries list, so for a
  // soccer game the two never both exist; if they ever do, BSD's is served and ESPN's is not compared (unobserved: 0 of 15 soccer competitions).
  const bsdUnavail = bsdLineups && bsdLineups.unavailablePlayers ? bsdLineups : null;
  const injuriesPick = firstPresent([['bsd', bsdUnavail?.injuriesCount], ['espn_summary', extractInjuriesCount(summaryResp, awayId, homeId)]]);
  const injuriesCount = injuriesPick.value;
  // What BSD said about its own answer, kept beside the group whether or not it was used: why it gave nothing, the lineup's state and beta (never defaulted), and the entries it listed but did not
  // count (a status that is neither word) or could not name.
  const bsdInjuriesNote = bsdLineups ? {
    ...(bsdLineups.reason ? { bsd: bsdLineups.reason } : {}),
    ...(bsdLineups.lineupStatus !== null ? { lineupStatus: bsdLineups.lineupStatus, beta: bsdLineups.beta } : {}),
    ...(bsdLineups.uncounted ? { uncounted: bsdLineups.uncounted } : {}),
    ...(bsdLineups.dropped ? { dropped: bsdLineups.dropped } : {}),
  } : {};
  const teamStats = extractTeamStatistics(summaryResp);
  const facts = board?.facts ?? null;
  // The scoreboard is the last source for period scores, for the families above, and never for a game the slate says has not started.
  const boardLines = LINESCORE_BOARD_FAMILIES.includes(sportFamily) && g.state !== 'pre';
  const linescoresAway = g.linescores?.away || nat?.linescores?.away || (boardLines ? boardLinescores(facts?.away) : null);
  const linescoresHome = g.linescores?.home || nat?.linescores?.home || (boardLines ? boardLinescores(facts?.home) : null);
  const awayFacts = boardSide(facts?.away, facts?.state);
  const homeFacts = boardSide(facts?.home, facts?.state);
  const live = boardLive(facts, sportFamily);
  const teamRead = [awayFacts, homeFacts].some(s => s.shortName !== null || s.rank !== null || s.records !== null);
  const probablesRead = Boolean(awayFacts.probable || homeFacts.probable);
  // Goals and cards: ESPN's scoreboard, and BSD's incidents where ESPN supplied none, for a match under way or over. A shootout's score follows the same order.
  const bsdScored = !live.scoring && g.state !== 'pre' && bsdIncidents?.scoring ? bsdIncidents : null;
  const scoring = live.scoring ?? bsdScored?.scoring ?? null;
  const shootoutOf = (facts_, side) => facts_.shootoutScore ?? bsdScored?.shootout?.[side] ?? null;
  // A group read off the scoreboard: ok with a value, unavailable when the scoreboard was asked and did not supply one, not_attempted when it was not asked.
  // These groups also say when their source's answer left its origin (fetchedAtOf): null where a group names no source, or where the time could not be read.
  const boardFetchedAt = board?.fetchedAt ?? null;
  const boardGroup = has => ({ state: has ? 'ok' : (board?.asked ? 'unavailable' : 'not_attempted'), source: has ? 'espn_scoreboard' : null, fetchedAt: has ? boardFetchedAt : null });
  // Two further states, for groups only: `not_applicable` (the game's state means none can exist) and `empty` (the source was asked and answered "none": a 0-0 match).
  const nothingYet = { state: 'not_applicable', source: null, fetchedAt: null };
  const noEvents = x => !x.goals.length && !x.redCards.length && !x.yellowCards.length;
  const scoringGroup = bsdScored ? { state: noEvents(bsdScored.scoring) ? 'empty' : 'ok', source: 'bsd', fetchedAt: bsdScored.fetchedAt ?? null }
    : facts?.state === 'pre' ? nothingYet
    : live.scoring && noEvents(live.scoring) ? { state: 'empty', source: 'espn_scoreboard', fetchedAt: boardFetchedAt }
    : live.scoring === null && bsdIncidents ? { state: 'unavailable', source: null, fetchedAt: null }
    : boardGroup(live.scoring !== null);
  const groups = {
    identity: ['slate', 'archive_twin'].includes(ident.espn)
      ? { state: 'ok', source: ident.espn }
      : { state: ident.espn === 'not_attempted' ? 'not_attempted' : 'unavailable', source: null, reason: ident.espn },
    venue: { state: venueName.value ? 'ok' : 'unavailable', source: venueName.source, citySource: venueCity.source, ...(nameConflict || bsdConflict ? { conflict: nameConflict || bsdConflict } : {}), ...(bsdVenue && !bsdVenue.venue ? { bsd: bsdVenue.reason || 'unavailable' } : {}) },
    broadcast: { state: streamPick.value ? 'ok' : 'unavailable', source: streamPick.source, ...(streamPick.source === 'nhl_native' ? { territory: NHL_NATIVE_TERRITORY } : {}) },
    linescores: {
      state: g.state === 'pre' ? 'not_applicable' : (linescoresAway || linescoresHome ? 'ok' : 'unavailable'),
      source: g.state === 'pre' ? null : (g.linescores?.away || g.linescores?.home ? 'slate' : (nat?.linescores?.away || nat?.linescores?.home ? 'nhl_native' : (linescoresAway || linescoresHome ? 'espn_scoreboard' : null))),
    },
    leaders: { state: leadersPick.value ? 'ok' : (asked ? 'unavailable' : 'not_attempted'), source: leadersPick.source },
    statistics: teamStats.sides.away || teamStats.sides.home
      ? { state: 'ok', source: 'espn_summary' }
      : teamStats.notStarted || g.state === 'pre'
        ? { state: 'not_applicable', source: null }
        : { state: summaryAttempted ? 'unavailable' : 'not_attempted', source: null, ...(teamStats.grouped ? { reason: 'grouped_figures_not_served' } : {}) },
    market: { state: pc ? 'ok' : (summaryAttempted ? 'unavailable' : 'not_attempted'), source: pc ? 'espn_summary' : null },
    injuries: { state: injuriesCount !== null ? 'ok' : (summaryAttempted || bsdLineups ? 'unavailable' : 'not_attempted'), source: injuriesPick.source, ...bsdInjuriesNote },
    series: { state: seriesPick.value ? 'ok' : (asked ? 'unavailable' : 'not_attempted'), source: seriesPick.source },
    brief: { state: brief ? 'ok' : (briefAttempted ? 'unavailable' : 'not_attempted'), source: brief ? 'archive' : null },
    // `scoreboard` is the read itself (context.round and context.note come from it); `team` is short name, rank and records; `probables` the starting pitcher or goalie.
    scoreboard: boardGroup(facts !== null),
    team: boardGroup(teamRead),
    probables: boardGroup(probablesRead),
    status: boardGroup(live.status !== null),
    situation: facts?.state && facts.state !== 'in' ? nothingYet : boardGroup(live.situation !== null),
    scoring: scoringGroup,
  };

  const contextSource = !contextOk
    ? 'unavailable'
    : (contextRow ? 'ok' : 'not_archived');

  return {
    schema: 'field.gio.v1',
    id: g.id || (g.espnEventId ? `espn:${g.espnEventId}` : null),
    archiveId: contextRow?.id || null,
    espnEventId: ident.espnEventId,
    // How the ESPN id was obtained, and every provider id the game is known by (crosswalk metadata: none of them is the GIO's identity, `id` is).
    // identity.bsd: how the BSD id was obtained (archive_stored, none, lookup_failed, not_attempted) or not_applicable for a sport BSD does not cover.
    identity: { espn: ident.espn, bsd: ident.bsd ?? 'not_attempted', providerIds: { espn: ident.espnEventId, nhle: ident.nhleGameId, bsd: ident.bsdEventId ?? null } },
    sport: g.sport || null,
    league: g.league || null,
    state: g.state || null,
    start: g.start || contextRow?.start_time || null,
    venue: {
      name: venueName.value,
      city: venueCity.value,
      state: venueInfo?.address?.state || null,
      // `grass` is the playing SURFACE (false: artificial turf, a court, a rink), not a roof: ESPN's summary venue has no roof key (keys id, guid, fullName, address, grass, images;
      // probed 2026-12-15 on 4 football events), so a turf football stadium would read true. It is served from the surface only for the sports in INDOOR_SURFACE_FAMILIES (basketball:
      // owner decision 2026-12-16); for hockey it is the ESPN scoreboard venue's own roof flag (roofOfRead), never the surface (2026-12-17); for every other sport it is null, because a
      // surface flag is not a roof. A venue with no `grass` key (soccer: 0 of 15 competitions carry it) says nothing either, so it is null, not false (outdoor).
      indoor: INDOOR_ROOF_FAMILIES.includes(sportFamily)
        ? (typeof roof?.indoor === 'boolean' ? roof.indoor : null)
        : (INDOOR_SURFACE_FAMILIES.includes(sportFamily) && typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null),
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
        linescores: linescoresAway,
        statistics: teamStats.sides.away,
        ...awayFacts,
        shootoutScore: shootoutOf(awayFacts, 'away'),
      },
      home: {
        name: g.home?.name || contextRow?.home || null,
        abbr: g.home?.abbr || null,
        score: g.home?.score ?? contextRow?.home_score ?? null,
        linescores: linescoresHome,
        statistics: teamStats.sides.home,
        ...homeFacts,
        shootoutScore: shootoutOf(homeFacts, 'home'),
      },
    },
    // The live facts of ESPN's scoreboard, each null when the scoreboard was not read or carried none (`provenance.groups` says which).
    status: live.status,
    situation: live.situation,
    scoring,
    // `scoreboard.*` sits beside the other feeds' values (`market`, `context.seasonSeriesSummary`, `venue.indoor`, `broadcast.streams`), which it does not replace: two feeds, both named.
    scoreboard: live.scoreboard,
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
    leaders: leadersPick.value ?? [],
    context: {
      brief,
      briefType,
      injuriesCount,
      // Per side, BSD only (ESPN has no suspension count and was not asked for names): null when BSD gave no entry, never 0 for "not reported".
      suspensionsCount: bsdUnavail?.suspensionsCount ?? null,
      // Every player BSD lists as unavailable, in BSD's order, with BSD's own `status` word and free-text `reason` (null when BSD sent none, never a made-up word).
      unavailablePlayers: bsdUnavail?.unavailablePlayers ?? null,
      seasonSeriesSummary,
      // ESPN's own words for the round and the event's headline note, null when it sent none.
      round: facts?.round ?? null,
      note: facts?.note ?? null,
    },
    provenance: {
      assembledAt,
      sources: {
        slate: slateOk ? 'ok' : 'unavailable',
        context: contextSource,
        summary: summaryOk ? 'ok' : 'unavailable',
        // Present only for a game the NHL adapter was asked about.
        ...(nat ? { nhl: nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable' } : {}),
        // Present only for a game whose roof flag was asked of ESPN's scoreboard (hockey with an ESPN id): ok when the scoreboard named the event and its venue carried the flag,
        // unavailable otherwise (the reason is in the route's answer to roofOfRead, not served: `indoor` is null).
        ...(roof?.asked ? { scoreboard: roof.ok && typeof roof.indoor === 'boolean' ? 'ok' : 'unavailable' } : {}),
        // Present only for a game BSD was asked about: ok when any BSD document supplied a value that was used (the venue, or at least one unavailable player), unavailable when BSD was asked and supplied none.
        ...(bsdVenue || bsdLineups || bsdIncidents ? { bsd: bsdVenue?.venue || bsdUnavail || bsdScored ? 'ok' : 'unavailable' } : {}),
      },
      groups,
    },
  };
}

// espnOffAllowed: (request) => boolean, the gate of the ESPN-off switch (below). index.js passes the admin-bearer check; the default refuses, so a caller that does not wire it cannot open the switch.
export async function handleV2GioRoute({ url, env, ctx, request, v2Leagues, espnBase, nhl = null, bsd = null, handleV2Games, findBriefs, corsHeaders, espnOffAllowed = () => false }) {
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

  // THE ESPN-OFF SWITCH (owner order 2026-12-16: "Yes, build the ESPN-off switch"; outbox/cc-session-2026-12-15-gio-source-resilience-phase3.md section 8.1). `?_espn=off`, from a caller that
  // passes `espnOffAllowed`, leaves ESPN's SUMMARY out of this one read, so the BSD venue fallback can be read on the deployed Worker, where ESPN otherwise always answers. It is the one
  // thing it does: the slate (ESPN's scoreboard), the archive, the NHL's own documents and BSD are read as always, and the ESPN request is simply not sent. The read is then the one
  // a REAL ESPN refusal gives (summaryAttempted, summaryOk false: sources.summary 'unavailable'), which is the point; it is marked by a response header, not by the body, and never cached.
  // Fail closed, and before any upstream work: not allowed is 401 (never a normal read, which a verifier could mistake for a switched one), and a value other than `off` is 400.
  const espnSwitch = url.searchParams.get('_espn');
  const espnOff = espnSwitch !== null;
  if (espnOff) {
    const refuse = (status, error) => new Response(JSON.stringify({ ok: false, error }), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (!espnOffAllowed(request)) return refuse(401, 'espn-off switch not authorized');
    if (espnSwitch !== 'off') return refuse(400, "_espn must be 'off' or absent");
  }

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
  // An NHL slate game is found by its slate id (`nhl:<NHL game id>`, which this has always matched) or by the bare NHL game id: no ESPN id is needed to ask for it.
  let slateGame = (slateJson.games || []).find(
    g => g.espnEventId === event || g.id === event || g.id === `espn:${event}` || (g.nhleGameId != null && String(g.nhleGameId) === event)
  );
  // The NHL's slate carries no ESPN id, and ESPN's id is what a page's archive row holds for an NHL game, so an unmatched number on that slate is looked for among the games'
  // archive twins, by the one rule in src/gio-identity.js. The date's rows are read once and used again below. A failed read is not "not found".
  let nhlRows = null;
  if (!slateGame && env.ARCHIVE_DB && /^\d+$/.test(event) && (slateJson.games || []).some(g => g.nhleGameId != null)) {
    try {
      nhlRows = await loadNhlDateRows(env.ARCHIVE_DB, date);
    } catch {
      return new Response(JSON.stringify({ ok: false, error: 'archive lookup failed', sport, date, event }), {
        status: 502,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    slateGame = slateJson.games.find(g => g.nhleGameId != null && resolveNhlTwins(g, date, nhlRows).espn.eventId === event);
  }
  if (!slateGame) {
    return new Response(JSON.stringify({ ok: false, error: 'game not found on slate', sport, date, event }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  let contextRow = null;
  let briefRow = null;
  let contextOk = true;

  // Identity. A game with an ESPN id on the slate has it. An NHL slate game has the NHL's own id and no ESPN id, so its ESPN twin is read from the archive, once, by the one rule in
  // src/gio-identity.js, and an answer that is not exactly one verified row leaves the ESPN id null (and says why in identity.espn). The ESPN id is then used exactly as a slate id is.
  const nhleId = slateGame.nhleGameId != null ? String(slateGame.nhleGameId) : null;
  let espnEventId = slateGame.espnEventId ? String(slateGame.espnEventId) : null;
  let espnVia = espnEventId ? 'slate' : 'not_attempted';
  let twinRow = null;
  if (!espnEventId && nhleId && env.ARCHIVE_DB) {
    try {
      const twins = resolveNhlTwins(slateGame, date, nhlRows ?? await loadNhlDateRows(env.ARCHIVE_DB, date));
      espnVia = twins.espn.status === 'resolved' ? 'archive_twin' : twins.espn.status;
      espnEventId = twins.espn.eventId;
      twinRow = twins.contextRow;
    } catch {
      espnVia = 'lookup_failed';
      contextOk = false;
    }
  }

  const briefIds = [...new Set([espnEventId, nhleId].filter(Boolean))];
  const briefAttempted = Boolean(env.ARCHIVE_DB && briefIds.length);
  if (briefAttempted) {
    try {
      if (twinRow) contextRow = twinRow;
      else if (slateGame.espnEventId) {
        contextRow = await env.ARCHIVE_DB.prepare(
          'SELECT id, sport, league, date, home, away, home_score, away_score, venue, note, start_time, away_team_id, home_team_id, bsd_event_id FROM regular_season_games WHERE espn_event_id = ? LIMIT 1'
        ).bind(String(slateGame.espnEventId)).first();
      }
      // The briefs of the game, the way GET /context/game/{id} reads them (findBriefs: game_id match or an id that embeds the id, newest created_at first), so the two
      // routes cannot disagree about which brief a game has. This was `SELECT brief_text FROM briefs WHERE game_id = ? ORDER BY updated_at DESC LIMIT 1`, which for event
      // 401910098 can see only the three rows whose game_id is the bare event id and took the one updated last, a game_live brief of a FINAL game, while /context/game
      // served the game_brief (D1 read 2026-12-15; outbox/cc-session-2026-12-15-relay-gio-route.md in field-laboratory).
      // An NHL game's briefs are keyed under BOTH ids (D1 read 2026-12-15, event 401892926 / game 2026020531: the pre-game, live and recap briefs under the ESPN id, a recap and a
      // night-owl under the NHL id, whose ids embed it), so each id is asked and the newest brief of all is served.
      const found = [];
      for (const id of briefIds) found.push(...((await findBriefs(env, id))?.gameBriefs ?? []));
      briefRow = newestBrief(found);
    } catch {
      contextOk = false;
    }
  }

  // The BSD id of a soccer game is read off the archive row, the one src/bsd-game-join.js wrote (home AND away in the same orientation, kickoff-gated). It is NOT derived from the slate's
  // names: measured 2026-12-15, the strict join on the slate's names agreed with the stored id on 22 of 25 games and lost 3 the archive had joined. A sport BSD does not cover
  // (no bsdLeagueId in V2_LEAGUES) is not_applicable; a game with no row, or a row with no id, is `none`; an archive read that failed is `lookup_failed`, not `none`.
  const bsdApplicable = Number.isFinite(v2Leagues?.[sport]?.bsdLeagueId);
  let bsdEventId = null;
  let bsdVia = bsdApplicable ? 'not_attempted' : 'not_applicable';
  if (bsdApplicable && briefAttempted) {
    if (!contextOk) bsdVia = 'lookup_failed';
    else if (/^\d+$/.test(String(contextRow?.bsd_event_id ?? ''))) { bsdEventId = String(contextRow.bsd_event_id); bsdVia = 'archive_stored'; }
    else bsdVia = 'none';
  }

  // The NHL's own documents (landing, right-rail), asked for every NHL slate game, in parallel with ESPN's summary: they carry what ESPN's summary does not for the leagues
  // ESPN is not asked about, and the games whose ESPN id could not be resolved still get their venue city, broadcasts, period scores, three stars and season series.
  const nativePromise = nhl?.base && nhleId
    ? fetchNhlNative({ base: nhl.base, headers: nhl.headers, nhleGameId: nhleId, live: slateGame.state === 'live', awayAbbr: slateGame.away?.abbr, homeAbbr: slateGame.home?.abbr })
    : Promise.resolve(null);

  // BSD's lineups document names who is unavailable and why. It is asked for every soccer game whose archive row stores a BSD id (the venue below only when a venue field is missing), in parallel with
  // ESPN's summary and the venue, and costs one upstream call per 120 s (predicted) or 3600 s (confirmed) per game through the edge cache; a game with no stored id, a league BSD does not cover, or
  // no BSD token costs none.
  const bsdLineupsPromise = bsdVia === 'archive_stored' && bsd?.base && bsd?.headers
    ? fetchBsdLineups({ base: bsd.base, headers: bsd.headers, bsdEventId })
    : Promise.resolve(null);

  let summaryResp = null;
  let summaryOk = false;
  // espnBase is the relay's ESPN_API_BASE, passed in so that this route follows the one constant that moves when ESPN's host flips (index.js, flipped twice in 2026).
  const summaryPath = espnSummaryPath(v2Leagues?.[sport]) ?? (nhleId ? NHL_ESPN_SUMMARY_PATH : null);
  const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);
  // ESPN's SCOREBOARD for the slate's date, read once in parallel with the summary, for the facts the game line holds and, for hockey, the venue's roof flag (the summary carries
  // neither). Where the slate reads this board (a league with an ESPN summary path), the URL and cache options are handleV2Games' own, so the two share one cache key; the
  // NHL's slate is NHLE's, so its read keeps the roof flag's own caching. The ESPN-off switch leaves it out as it leaves the summary out, and it reads as a refusal would (asked,
  // nothing supplied). Asked only for a game whose ESPN id is known: no id, no read.
  const boardAsked = summaryAttempted;
  const slateReadsBoard = espnSummaryPath(v2Leagues?.[sport]) !== null;
  const boardPromise = !boardAsked ? Promise.resolve(null)
    : espnOff ? Promise.resolve({ asked: true, ok: false, event: null, reason: 'not_sent' })
    : fetchEspnScoreboardEvent({
      espnBase, path: summaryPath, query: v2Leagues?.[sport]?.espnQuery ?? null, date, espnEventId,
      cf: slateReadsBoard
        ? url => ({ cacheTtl: 15, cacheEverything: true, cacheKey: url })
        : { cacheEverything: true, cacheTtl: slateGame.state === 'live' ? 30 : 300 },
    });
  if (summaryAttempted && !espnOff) {
    const sumUrl = `${espnBase}/sports/${summaryPath}/summary?event=${encodeURIComponent(espnEventId)}`;
    try {
      const r = await fetch(sumUrl, { cf: { cacheEverything: true, cacheTtl: slateGame.state === 'live' ? 30 : 300 } });
      summaryOk = r.ok;
      if (r.ok) summaryResp = await r.json();
    } catch {
      summaryOk = false;
    }
  }
  const nativeNhl = await nativePromise;
  const read = await boardPromise;
  const roof = read && INDOOR_ROOF_FAMILIES.includes(sportFamilyOf(v2Leagues?.[sport])) ? roofOfRead(read) : null;
  const board = read ? boardOfRead(read) : null;

  // BSD is the fallback for a venue ESPN left empty: asked only when a stored id exists AND the name or the city is missing from ESPN's summary, the slate and the archive row. With ESPN's
  // summary answering (18 of 18 soccer cells of the 2026-12-15 sweep carried both), this is zero BSD calls.
  const bsdVenue = bsdVia === 'archive_stored' && bsd?.base && bsd?.headers && bsdVenueNeeded({ espnVenue: summaryResp?.gameInfo?.venue, slateVenue: slateGame.venue, archiveVenue: contextRow?.venue })
    ? await fetchBsdVenue({ base: bsd.base, headers: bsd.headers, bsdEventId, expectedStart: slateGame.start || contextRow?.start_time || null })
    : null;
  const bsdLineups = await bsdLineupsPromise;
  // BSD's incidents are the fallback for goals and cards: asked only for a match under way or over, with a stored id, when ESPN's scoreboard supplied no scoring (not asked, refused, switched
  // off, or an event with no list). With ESPN answering this is zero BSD calls.
  const bsdIncidents = bsdVia === 'archive_stored' && bsd?.base && bsd?.headers && slateGame.state !== 'pre' && !board?.facts?.scoring
    ? await fetchBsdIncidents({ base: bsd.base, headers: bsd.headers, bsdEventId, live: slateGame.state === 'live', awayAbbr: slateGame.away?.abbr ?? null, homeAbbr: slateGame.home?.abbr ?? null })
    : null;

  const gio = assembleGioV1({
    slateGame,
    contextRow,
    briefRow,
    summaryResp,
    slateOk: true,
    contextOk,
    summaryOk,
    nativeNhl,
    identity: { espn: espnVia, espnEventId, nhleGameId: nhleId, bsd: bsdVia, bsdEventId },
    bsdVenue,
    bsdLineups,
    bsdIncidents,
    sportFamily: sportFamilyOf(v2Leagues?.[sport]),
    roof,
    board,
    summaryAttempted,
    briefAttempted,
  });

  const ttl = slateGame.state === 'live' ? 30 : 300;
  return new Response(JSON.stringify(gio), {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      // A read with ESPN's summary left out is never stored: it would stand in, for the next reader, for the game's ordinary object. The header is how the one who asked sees that the switch took.
      'Cache-Control': espnOff ? 'no-store' : `public, max-age=${ttl}`,
      ...(espnOff ? { 'X-FIELD-Espn-Switch': 'off' } : {}),
    },
  });
}
