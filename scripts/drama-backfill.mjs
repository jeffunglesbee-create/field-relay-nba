// One-shot drama_peak backfill for field-relay-nba.
// Fetches game list from relay, computes scores, writes results via
// the relay's POST /archive/drama-by-id endpoint (uses relay's own
// ARCHIVE_DB binding — no CLOUDFLARE_API_TOKEN scope required).
//
// Scoring formulas ported verbatim from CC-CMD-2026-07-04-container-drama-backfill-v2.md.

import { setTimeout as sleep } from 'node:timers/promises';
import { resolveAFLTeamKey } from '../src/identity-resolver.js';

const RELAY      = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const BATCH_SIZE = 20;
const MAX_BATCHES = 30;   // safety cap (600 games max)
const DELAY_MS   = 200;
const ESPN_AFL_SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/australian-football/afl/scoreboard';

// A read that failed is not a score. /archive/drama-by-id only writes while
// drama_peak IS NULL (CC-CMD-2026-07-06), so ANY value written here is final,
// and /archive/drama-missing lists only NULL rows, so a game left NULL is simply
// tried again on the next scheduled run. Only ESPN saying the event does not
// exist (404/410, passed through by the relay's relayFetch) is a fact about the
// game and justifies the 0 "cannot be scored" mark. Everything else (403 from
// ESPN's edge, 429, 5xx, a network error, a malformed body) is a failure to read:
// nothing is written for that game this run. Measured: 2026-10-31 19:37Z, a 403
// for Bayern v Dortmund (event 401884754) was stored as 0 and stayed 0, while
// the same request answers 200 today (CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score).
// Soccer retry window (owner ruling 2026-12-11, D3 of CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard:
// "bounded retry, 7 days"). A soccer game that is still NULL is read again on every run (a failed read, or a
// reading that does not rebuild the game's final, leaves it NULL), and a feed that is late or corrected is the only
// thing that makes a second read worth anything. After SOCCER_RETRY_DAYS days from the game's date it is not read
// again: nothing is written, not even the 0 "cannot be scored" (write-once, so it would forfeit a game that
// ESPN may yet complete, which is also why the owner ruled against it), and the row stays NULL. The run does not
// fail for it. The count runs from the game's date because a run keeps no memory of when it first failed; the
// scheduled run reads a new final within hours, so the date is the first attempt to within a day.
const SOCCER_RETRY_DAYS = 7;

// The day the run counts from: today in UTC, or DRAMA_BACKFILL_TODAY (YYYY-MM-DD) when a check must not depend on
// the clock. A value that is set and is not a date stops the run before it lists anything.
function runDate() {
  const given = process.env.DRAMA_BACKFILL_TODAY;
  if (given === undefined) return new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(given) || Number.isNaN(Date.parse(`${given}T00:00:00Z`))) {
    throw new Error(`DRAMA_BACKFILL_TODAY must be a YYYY-MM-DD date, got ${JSON.stringify(given)}`);
  }
  return given;
}
// A soccer game dated before this day is outside the window; a game dated exactly SOCCER_RETRY_DAYS before the run is not.
function soccerRetryCutoff(today) {
  return new Date(Date.parse(`${today}T00:00:00Z`) - SOCCER_RETRY_DAYS * 86400000).toISOString().slice(0, 10);
}

class EspnStatusError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
const ESPN_EVENT_ABSENT = new Set([404, 410]);

// A soccer reading is held to the game's own final. The key events are a reconstruction of a game whose score
// the row already carries; when they do not rebuild that score, they are not a reading of that game, and what
// they would produce (a 0-0 series for a game with goals) is a measurement of the reader, not of the game.
// Measured 2026-12-11 (CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard): the goal filter dropped
// ESPN's "Penalty - Scored", so 145 of 875 reconstructions were short by exactly their penalty goals and 33 of
// 34 stored games with goals held the 0-0 arc. Nothing is written for such a game; it stays NULL and is retried.
class TallyMismatchError extends Error {}

// Where a refused read came from, for the log line. The relay stamps its own ESPN pass-through
// with X-RELAY-Error (`espn-summary-403` = the relay reached ESPN and ESPN answered 403; `none` =
// the answer did not come from that path), and the last segment of cf-ray names the Cloudflare
// data centre that served it. The 403s of 2026-10-31 (this script) and 2026-11-03 (the reset) stayed
// unattributed because only the status was logged: ESPN's edge, the relay, or Cloudflare in front
// of it could not be told apart (CC-CMD-2026-11-03-drama-backfill-error-is-not-a-score).
function servedBy(res) {
  // A header that is absent is stated as absent; it is not collapsed into an empty string.
  const relayError = res.headers.get('x-relay-error');
  const ray = res.headers.get('cf-ray');
  const dataCentre = ray === null ? 'unknown' : ray.split('-').pop();
  return `X-RELAY-Error: ${relayError === null ? 'none' : relayError}; data centre: ${dataCentre}`;
}

// === Drama scoring — exact port from CC-CMD v2, verbatim ===
function dramaScoreLive(st, sport, homeRank, awayRank) {
  const homeScore = st.homeScore ?? 0;
  const awayScore = st.awayScore ?? 0;
  const diff   = Math.abs(homeScore - awayScore);
  const period = st.period ?? 1;
  const clock  = st.clock ?? '';
  let base = 0, timeBonus = 0, sitBonus = 0, upsetBonus = 0;

  if (sport === 'mlb') {
    base = diff===0 ? 1.0 : diff===1 ? 0.85 : diff===2 ? 0.55 : diff<=4 ? 0.28 : 0.08;
    if (period>=10) timeBonus=22;
    else if (period>=9) timeBonus=16;
    else if (period>=7) timeBonus=7;
    const isFinalPeriod = period >= 9;
    const onFirst  = st.onFirst  ?? false;
    const onSecond = st.onSecond ?? false;
    const onThird  = st.onThird  ?? false;
    const outs    = st.outs    ?? 0;
    const balls   = st.balls   ?? 0;
    const strikes = st.strikes ?? 0;
    const runners = [onFirst, onSecond, onThird].filter(Boolean).length;
    const risp    = onSecond || onThird;
    if (runners===3 && outs===2)          sitBonus += isFinalPeriod ? 20 : 12;
    else if (runners===3)                 sitBonus += isFinalPeriod ? 15 : 8;
    else if (risp && outs===2)            sitBonus += isFinalPeriod ? 10 : 6;
    if (balls===3 && strikes===2 && risp) sitBonus += 8;
    if (outs===2 && period>=7)            sitBonus += 5;
  } else if (sport === 'wnba' || sport === 'nba') {
    base = diff===0 ? 1.0 : diff<=3 ? 0.82 : diff<=7 ? 0.52 : diff<=14 ? 0.22 : 0.05;
    // ESPN writes a basketball clock as m:ss, and as bare seconds ("34.8") inside the last minute.
    const mins = clock.includes(':') ? (parseInt(clock) || 0) : 0;
    if (period>4) timeBonus=22;
    else if (period>=3 && mins<2) timeBonus=18;
    else if (period===4) timeBonus=10;
    else if (period===3) timeBonus=5;
  } else if (sport === 'nhl' || sport === 'football') {
    // The app's table for hockey and both kinds of American football.
    base = diff===0 ? 1.0 : diff<=3 ? 0.82 : diff<=7 ? 0.52 : diff<=14 ? 0.22 : 0.05;
    // Whole minutes LEFT in the period; "0:34" is 0, and a play with no readable clock earns no late bonus.
    const mins = clock.includes(':') ? parseInt(clock) : NaN;
    if (sport === 'nhl') {
      if (period>3) timeBonus=25;
      else if (period===3 && mins<5) timeBonus=18;
      else if (period===3) timeBonus=8;
      // Goalie pulled and delayed penalty are not in ESPN's play data, so those two bonuses are not scored.
      if (st.powerPlay && diff===0) sitBonus += 18;
      else if (st.powerPlay && diff<=1) sitBonus += 15;
    } else {
      if (period>4) timeBonus=20;
      else if (period===4 && mins<2) timeBonus=18;
      else if (period===4) timeBonus=8;
      else if (period===2 && mins<2) timeBonus=5;
      if (st.down===4) sitBonus += period>=4 ? 8 : 5;
      if (st.down>0 && st.yardsToEndzone<=20) sitBonus += 5;
    }
  } else if (sport === 'afl') {
    base = diff===0 ? 1.0 : diff<6 ? 0.82 : diff<=18 ? 0.60 : diff<=36 ? 0.28 : 0.05;
    const q = period;
    const mins = parseInt(clock) || 0;
    if (q>=4 && mins<5) timeBonus=22;
    else if (q>=4) timeBonus=14;
    else if (q===3) timeBonus=5;
  } else {
    // soccer
    base = diff===0 ? 1.0 : diff===1 ? 0.72 : diff===2 ? 0.32 : 0.06;
    const minNum = parseInt(clock) || 0;
    if (period>=3)       timeBonus=24;
    else if (minNum>=90) timeBonus=18;
    else if (minNum>=80) timeBonus=10;
    else if (minNum>=70) timeBonus=5;
    if ((clock||'').includes('+')) sitBonus += 8;
    // WC-advancement sitBonus OMITTED — live-only signal, unavailable for historical games
    if (homeRank != null && awayRank != null) {
      const rankGap = Math.abs(homeRank - awayRank);
      // Fitted on 79 WC26 games via OLS (2026-07-05); current FIFA rankings as stated proxy for
      // at-kickoff rank (all games within 5 weeks). Partial r=0.370 p<0.001 controlling score_diff.
      // Close-game model: drama_delta = -3.49 + 0.123*rankGap (r=0.335, p=0.026, n=44 close games).
      // Threshold ~28 baked in via max(0,...); replaces hand-picked threshold=30, floor(gap/10).
      if (diff <= 1) upsetBonus = Math.max(0, Math.min(15, Math.round(-3.49 + 0.123 * rankGap)));
    }
  }

  const raw = base * 52 + timeBonus + sitBonus + upsetBonus;
  return Math.min(100, Math.max(0, Math.round(raw)));
}

function computeDramaRetroactive(states, sport, homeRank, awayRank) {
  if (!states || states.length === 0) return { peak: 0, arc: [] };
  const scores = states.map(st => dramaScoreLive(st, sport, homeRank, awayRank));
  return { peak: Math.max(...scores), arc: scores };
}

// === ESPN data via relay proxy ===
async function fetchMLBHistoricalStates(espnEventId) {
  const url = `${RELAY}/espn-summary/sports/baseball/mlb/summary?event=${espnEventId}`;
  const res = await fetch(url);
  if (!res.ok) throw new EspnStatusError(`ESPN MLB ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);
  const data = await res.json();
  const plays = data.plays || [];
  if (plays.length === 0) return [];
  // Real ESPN play shape confirmed 2026-08-03 (CC-CMD-2026-08-03-fix-drama-
  // backfill-situational-fields TASK 1, live event 401696639): there is no
  // `situation` sub-object at all. onFirst/onSecond/onThird/outs are
  // top-level keys on the play object -- onFirst/onSecond/onThird are
  // present (as an object, e.g. {athlete:{id}}) only when that base is
  // occupied, and absent (undefined) otherwise, so Boolean(p.onFirst) is
  // the correct occupied/empty test. balls/strikes are NOT top-level --
  // they live nested under `pitchCount` (confirmed identical to the
  // sibling `resultCount` in every sampled play).
  return plays.map(p => ({
    homeScore: p.homeScore ?? 0,
    awayScore: p.awayScore ?? 0,
    period:    p.period?.number ?? 1,
    clock:     p.clock?.displayValue || '',
    onFirst:   Boolean(p.onFirst),
    onSecond:  Boolean(p.onSecond),
    onThird:   Boolean(p.onThird),
    outs:      p.outs ?? 0,
    balls:     p.pitchCount?.balls   ?? 0,
    strikes:   p.pitchCount?.strikes ?? 0,
  }));
}

// The running score ESPN prints on each play is off by a few points in some games, while the points of the scoring
// plays add up to the official final: NBA 541 of 545 against 530 for the running column, WNBA 241 of 247 for both
// (measured 2026-12-26). The score at each play is therefore the sum so far.
async function fetchBasketballHistoricalStates(espnEventId, league) {
  const url = `${RELAY}/espn-summary/sports/basketball/${league}/summary?event=${espnEventId}`;
  const res = await fetch(url);
  if (!res.ok) throw new EspnStatusError(`ESPN ${league.toUpperCase()} ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);
  const data = await res.json();
  const plays = data.plays || [];
  if (plays.length === 0) return [];
  const homeId = data.header?.competitions?.[0]?.competitors?.find(c => c.homeAway === 'home')?.team?.id;
  if (!homeId) throw new Error(`ESPN ${league.toUpperCase()} event ${espnEventId}: the summary names no home team`);
  let homeScore = 0, awayScore = 0;
  return plays.map(p => {
    if (p.scoringPlay) {
      if (p.team?.id === homeId) homeScore += Number(p.scoreValue) || 0;
      else awayScore += Number(p.scoreValue) || 0;
    }
    return { homeScore, awayScore, period: p.period?.number ?? 1, clock: p.clock?.displayValue || '' };
  });
}

// Hockey's running score holds the shootout tally after a shootout, so the score at each play is the goals so far, as in
// basketball. A shootout is one goal to its winner in the final, and ESPN lists every scored attempt in some games and
// only the deciding one in others, so attempts (period "SO") are counted apart and the winner gets one goal at the end;
// a second overtime ("2OT") is ordinary play. Its play clock counts UP (time elapsed in the period) and the scoring rules read time left, as the live
// clock shows it. A power-play goal ends the power play; a short-handed goal does not.
async function fetchHockeyHistoricalStates(espnEventId) {
  const res = await fetch(`${RELAY}/espn-summary/sports/hockey/nhl/summary?event=${espnEventId}`);
  if (!res.ok) throw new EspnStatusError(`ESPN NHL ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);
  const data = await res.json();
  const plays = data.plays || [];
  if (plays.length === 0) return [];
  const homeId = data.header?.competitions?.[0]?.competitors?.find(c => c.homeAway === 'home')?.team?.id;
  if (!homeId) throw new Error(`ESPN NHL event ${espnEventId}: the summary names no home team`);
  let homeScore = 0, awayScore = 0, homeShootout = 0, awayShootout = 0;
  const states = plays.map(p => {
    if (p.scoringPlay) {
      if (p.period?.displayValue === 'SO') {
        if (p.team?.id === homeId) homeShootout++;
        else awayShootout++;
      } else if (p.team?.id === homeId) homeScore += Number(p.scoreValue) || 0;
      else awayScore += Number(p.scoreValue) || 0;
    }
    const [m, sec] = String(p.clock?.displayValue || '').split(':').map(Number);
    const left = 20 * 60 - (m * 60 + sec);
    const strength = p.strength?.text;
    return {
      homeScore, awayScore, period: p.period?.number ?? 1,
      clock: Number.isFinite(left) ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '',
      powerPlay: strength === 'Shorthanded' || (strength === 'Power Play' && !p.scoringPlay),
    };
  });
  if (homeShootout > awayShootout) states[states.length - 1].homeScore++;
  else if (awayShootout > homeShootout) states[states.length - 1].awayScore++;
  return states;
}

// NFL and college football keep their plays inside drives, each carrying the down it began on. The running score printed on a
// play can be wrong (a point-after shown as a penalty with 6, a score printed early in mid-drive, one point too many on the last
// play), and the scoring plays are listed apart with the score after each, so a play's score is the latest scoring play at
// or before it, matched by play id.
async function fetchFootballHistoricalStates(espnEventId, league) {
  const res = await fetch(`${RELAY}/espn-summary/sports/football/${league}/summary?event=${espnEventId}`);
  if (!res.ok) throw new EspnStatusError(`ESPN ${league} ${res.status} for event ${espnEventId} [${servedBy(res)}]`, res.status);
  const data = await res.json();
  const plays = (data.drives?.previous || []).flatMap(d => d.plays || []);
  const scored = new Map((data.scoringPlays || []).map(s => [s.id, s]));
  let homeScore = 0, awayScore = 0, found = 0;
  const states = plays.map(p => {
    const score = scored.get(p.id);
    if (score) { ({ homeScore, awayScore } = score); found++; }
    return {
      homeScore,
      awayScore,
      period:    p.period?.number ?? 1,
      clock:     p.clock?.displayValue || '',
      down:      p.start?.down ?? 0,
      yardsToEndzone: p.start?.yardsToEndzone ?? null,
    };
  });
  if (plays.length && found !== scored.size) {
    throw new TallyMismatchError(`${scored.size - found} of ${scored.size} scoring plays are not in the drives`);
  }
  return states;
}

// === AFL scoreboard — fetched ONCE per run, matched by team+date (not espn_event_id) ===

function buildAFLStates(homeLS, awayLS) {
  const states = [];
  let cumH = 0, cumA = 0;
  for (let i = 0; i < 4; i++) {
    cumH += homeLS[i] || 0;
    cumA += awayLS[i] || 0;
    states.push({ homeScore: cumH, awayScore: cumA, period: i + 1, clock: '0:00' });
  }
  return states;
}

let _aflIndexCache = null;
async function getAFLScoreboardIndex() {
  if (_aflIndexCache !== null) return _aflIndexCache;
  console.log('  [afl] Fetching ESPN AFL season scoreboard (limit=500)...');

  // ?dates=2026&limit=500 returns the full season (216 events, rounds 1-23 + finals)
  // vs ?dates=2026 alone which caps at 100 events (only through round 10 / May 21).
  const r0 = await fetch(`${ESPN_AFL_SCOREBOARD}?dates=2026&limit=500`);
  if (!r0.ok) throw new EspnStatusError(`ESPN AFL scoreboard ${r0.status}`, r0.status);
  const allEvents = (await r0.json()).events || [];
  console.log(`  [afl] Fetched ${allEvents.length} events`);

  const index = new Map();
  const extractLS = arr => (arr || []).map(l =>
    typeof l === 'object' && l !== null ? (l.value ?? 0) : (l ?? 0));

  for (const ev of allEvents) {
    const comp = ev.competitions?.[0] || {};
    if (comp.status?.type?.name !== 'STATUS_FINAL') continue;

    const competitors = comp.competitors || [];
    const homeComp = competitors.find(c => c.homeAway === 'home');
    const awayComp = competitors.find(c => c.homeAway === 'away');
    if (!homeComp || !awayComp) continue;

    const homeLS = extractLS(homeComp.linescores);
    const awayLS = extractLS(awayComp.linescores);
    if (homeLS.length < 4 || awayLS.length < 4) continue;

    const homeName = homeComp.team?.displayName || '';
    const awayName = awayComp.team?.displayName || '';
    const date = (ev.date || '').slice(0, 10);

    index.set(`${resolveAFLTeamKey(homeName)}|${resolveAFLTeamKey(awayName)}|${date}`, { homeLS, awayLS });
  }

  _aflIndexCache = index;
  console.log(`  [afl] Index: ${index.size} completed games with full quarter linescores`);
  return index;
}

async function fetchSoccerHistoricalStates(espnEventId, leagueSlug) {
  const url = `${RELAY}/espn-summary/sports/soccer/${leagueSlug}/summary?event=${espnEventId}`;
  const res = await fetch(url);
  if (!res.ok) throw new EspnStatusError(`ESPN soccer ${res.status} for event ${espnEventId} (${leagueSlug}) [${servedBy(res)}]`, res.status);
  const data = await res.json();

  const comps     = data.header?.competitions?.[0]?.competitors ?? [];
  const homeComp  = comps.find(c => c.homeAway === 'home');
  const homeTeamId = homeComp?.team?.id;

  const keyEvents = (data.keyEvents || []).filter(e => {
    const txt  = (e.type?.text || '').toLowerCase();
    const abbr = (e.type?.abbreviation || '').toLowerCase();
    // ESPN types a converted penalty "Penalty - Scored" with an empty abbreviation; "Penalty - Saved",
    // "Penalty - Missed" and "Penalty - Hit Woodwork" are not goals, so the match is the whole type text.
    return txt.includes('goal') || abbr === 'g' || txt === 'penalty - scored';
  });

  const states = [];
  let homeScore = 0, awayScore = 0;
  const FIVE_MIN = 5;
  let prevMin = 0, prevPeriod = 1;

  states.push({ homeScore: 0, awayScore: 0, period: 1, clock: '0' });

  for (const e of keyEvents) {
    const period   = e.period?.number ?? 1;
    const clockStr = e.clock?.displayValue || String(prevMin);
    const minNum   = parseInt(clockStr) || 0;

    for (let m = prevMin + FIVE_MIN; m < minNum; m += FIVE_MIN) {
      states.push({ homeScore, awayScore, period: prevPeriod, clock: String(m) });
    }

    if (homeTeamId && e.team?.id === homeTeamId) homeScore++;
    else awayScore++;

    states.push({ homeScore, awayScore, period, clock: clockStr });
    prevMin = minNum;
    prevPeriod = period;
  }

  const endMin = Math.max(90, prevMin);
  for (let m = prevMin + FIVE_MIN; m <= endMin; m += FIVE_MIN) {
    states.push({ homeScore, awayScore, period: prevPeriod, clock: String(m) });
  }

  return states;
}

// === Sport classification ===
function classifySport(sport) {
  if (!sport) return 'other';
  const s = sport.toLowerCase();
  if (s === 'mlb') return 'mlb';
  if (s === 'wnba') return 'wnba';
  if (s === 'nba') return 'nba';
  if (s === 'nhl') return 'nhl';
  if (s === 'nfl' || s === 'cfb') return 'football';
  if (s === 'afl') return 'afl';
  // Five competitions whose names hold none of the substrings below were stored 0 "cannot be scored" by the
  // fall-through to 'other' (628 finals, 2026-08-07 to 2026-12-09). Exact names, as 's === epl' is, so a
  // name that merely contains one of them (a women's or youth competition) is not pulled in.
  if (s === 'epl' || s === 'serie a' || s === 'efl championship' || s === 'fa cup' || s === 'efl cup' || s === 'efl trophy' || s === 'scottish championship' ||
      s.includes('soccer') || s.includes('world cup') || s.includes('wc26') ||
      s.includes('fifa') || s.includes('mls') || s.includes('liga') ||
      s.includes('ligue') || s.includes('premier') || s.includes('league')) return 'soccer';
  return 'other';
}

function soccerLeagueSlug(sport) {
  const s = (sport || '').toLowerCase();
  if (s.includes('world cup') || s.includes('fifa') || s.includes('wc26')) return 'fifa.world';
  if (s.includes('mls')) return 'usa.1';
  if (s === 'epl') return 'eng.1';
  return 'fifa.world';
}

// === FIFA rankings (in-memory cache) ===
const rankCache = new Map();
async function getFifaRanking(teamName) {
  if (rankCache.has(teamName)) return rankCache.get(teamName);
  try {
    const res = await fetch(`${RELAY}/fifa-rankings/${encodeURIComponent(teamName)}`);
    if (!res.ok) { rankCache.set(teamName, null); return null; }
    const data = await res.json();
    const rank = data.rank ?? null;
    rankCache.set(teamName, rank);
    return rank;
  } catch {
    rankCache.set(teamName, null);
    return null;
  }
}

// === Relay write — exact ID, no fuzzy match ===
async function writeGameDrama(gameId, peak, arc) {
  const res = await fetch(`${RELAY}/archive/drama-by-id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: gameId, drama_peak: peak, drama_arc: arc }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`drama-by-id ${res.status}: ${txt.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data.ok) throw new Error(`drama-by-id error: ${data.error} (id=${gameId})`);
  return data;
}

// === The tally guard ===
// Both sides, not the total: a reconstruction that puts the goals on the wrong team is as wrong as one that
// drops them. A stored final that is not a pair of integers is not a final to compare with.
function assertTallyMatches(states, game) {
  const last = states[states.length - 1];
  const sh = game.home_score, sa = game.away_score;
  if (!Number.isInteger(sh) || !Number.isInteger(sa)) {
    throw new TallyMismatchError(`the game's stored final is not readable (home_score=${sh}, away_score=${sa})`);
  }
  if (last.homeScore !== sh || last.awayScore !== sa) {
    throw new TallyMismatchError(`the play-by-play events rebuild ${last.homeScore}-${last.awayScore}, the game's stored final is ${sh}-${sa}`);
  }
}

// === Main ===
async function main() {
  console.log('=== Drama Peak Backfill ===');
  console.log(`Relay: ${RELAY}`);
  const retryCutoff = soccerRetryCutoff(runDate());
  console.log(`Soccer retry window: ${SOCCER_RETRY_DAYS} days; a soccer game dated before ${retryCutoff} is not read\n`);

  let totalProcessed = 0, totalErrors = 0, batchNum = 0;
  const touchedDates = new Set();
  // Games whose read failed this run. They stay NULL (so the next run retries
  // them) and are not attempted again in this one: /archive/drama-missing keeps
  // listing a NULL row, so without this set the loop would refetch it every batch.
  const deferred = new Set();
  // Soccer games outside the retry window this run. They are in `deferred` too (so a batch of them ends the loop) and are
  // reported apart, because they are not a failure and are not retried.
  const stale = new Set();

  while (batchNum < MAX_BATCHES) {
    batchNum++;
    const res = await fetch(`${RELAY}/archive/drama-missing?limit=${BATCH_SIZE}`);
    if (!res.ok) {
      console.error(`drama-missing HTTP ${res.status} on batch ${batchNum}`);
      break;
    }
    const payload = await res.json();
    const games   = payload.games || [];

    if (games.length === 0) {
      console.log(`Batch ${batchNum}: 0 games — backfill complete`);
      break;
    }
    const fresh = games.filter(g => !deferred.has(g.id));
    if (fresh.length === 0) {
      const outside = games.filter(g => stale.has(g.id)).length;
      console.log(`Batch ${batchNum}: ${games.length} games, all deferred in this run (${games.length - outside} after a failed or disagreeing read: they stay NULL and are retried on the next run; ${outside} older than ${SOCCER_RETRY_DAYS} days: not read, not retried); stopping. Games past the relay's ${BATCH_SIZE}-game window are not reached this run.`);
      break;
    }
    console.log(`Batch ${batchNum}: ${games.length} games${fresh.length < games.length ? ` (${games.length - fresh.length} deferred this run)` : ''}`);

    for (const game of fresh) {
      const sport = classifySport(game.sport);
      const label = `${game.sport} | ${game.home} vs ${game.away} (${game.date}) [event=${game.espn_event_id}]`;

      if (sport === 'soccer' && game.espn_event_id && game.date < retryCutoff) {
        deferred.add(game.id);
        stale.add(game.id);
        console.log(`  [stale] ${label}: older than ${SOCCER_RETRY_DAYS} days (dated before ${retryCutoff}); not read, nothing written, stays NULL`);
        continue;
      }

      touchedDates.add(game.date);

      if (!game.espn_event_id || sport === 'other') {
        await writeGameDrama(game.id, 0, null);
        console.log(`  [skip] ${label} → 0`);
        totalProcessed++;
        await sleep(DELAY_MS);
        continue;
      }

      try {
        let states, homeRank = null, awayRank = null;

        if (sport === 'mlb') {
          states = await fetchMLBHistoricalStates(game.espn_event_id);
        } else if (sport === 'wnba' || sport === 'nba') {
          states = await fetchBasketballHistoricalStates(game.espn_event_id, sport);
          // A value is written once, so the plays have to rebuild the game's own final first.
          if (states.length > 0) assertTallyMatches(states, game);
        } else if (sport === 'nhl') {
          // Some NHL games are also held in a second row under the league's own 10-digit id, which ESPN has no event
          // for; the value goes on the ESPN row.
          if (/^\d{10}$/.test(game.espn_event_id)) {
            await writeGameDrama(game.id, 0, null);
            console.log(`  [league-id] ${label} → 0`);
            totalProcessed++;
            await sleep(DELAY_MS);
            continue;
          }
          states = await fetchHockeyHistoricalStates(game.espn_event_id);
          if (states.length > 0) assertTallyMatches(states, game);
        } else if (sport === 'football') {
          states = await fetchFootballHistoricalStates(game.espn_event_id, game.sport === 'NFL' ? 'nfl' : 'college-football');
          if (states.length > 0) assertTallyMatches(states, game);
        } else if (sport === 'afl') {
          const index = await getAFLScoreboardIndex();
          const key1 = `${resolveAFLTeamKey(game.home)}|${resolveAFLTeamKey(game.away)}|${game.date}`;
          const key2 = `${resolveAFLTeamKey(game.away)}|${resolveAFLTeamKey(game.home)}|${game.date}`;
          const entry = index.get(key1) || index.get(key2);
          if (!entry) {
            await writeGameDrama(game.id, 0, null);
            console.log(`  [no-match/afl] ${label} → 0`);
            totalProcessed++;
            await sleep(DELAY_MS);
            continue;
          }
          states = buildAFLStates(entry.homeLS, entry.awayLS);
        } else {
          const slug = soccerLeagueSlug(game.sport);
          states = await fetchSoccerHistoricalStates(game.espn_event_id, slug);
          assertTallyMatches(states, game);
          [homeRank, awayRank] = await Promise.all([
            getFifaRanking(game.home),
            getFifaRanking(game.away),
          ]);
        }

        if (!states || states.length === 0) {
          await writeGameDrama(game.id, 0, null);
          console.log(`  [no-states] ${label} → 0`);
        } else {
          const { peak, arc } = computeDramaRetroactive(states, sport, homeRank, awayRank);
          await writeGameDrama(game.id, peak, arc);
          console.log(`  [ok] ${label} → drama_peak=${peak}`);
        }
        totalProcessed++;
      } catch (err) {
        // A game whose plays still do not rebuild its final a week on is not going to. It stays NULL
        // and is read again, but it no longer turns every scheduled run red.
        if (err instanceof TallyMismatchError && ['nba', 'wnba', 'nhl', 'football'].includes(sport) && game.date < retryCutoff) {
          deferred.add(game.id);
          console.log(`  [unbuildable] ${label}: ${err.message}; more than ${SOCCER_RETRY_DAYS} days old, nothing written, stays NULL`);
          await sleep(DELAY_MS);
          continue;
        }
        console.error(`  [${err instanceof TallyMismatchError ? 'disagree' : 'error'}] ${label}: ${err.message}`);
        if (err instanceof EspnStatusError && ESPN_EVENT_ABSENT.has(err.status)) {
          // ESPN says the event does not exist: the game cannot be scored, which is what 0 means.
          try {
            await writeGameDrama(game.id, 0, null);
            console.error(`  [absent] ${label} → 0 (ESPN ${err.status})`);
          } catch (werr) {
            deferred.add(game.id);
            console.error(`  [deferred] ${label}: the 0 was not stored (${werr.message}); stays NULL, retried on the next run`);
          }
        } else {
          deferred.add(game.id);
          console.error(`  [deferred] ${label}: nothing written, stays NULL, retried on the next run`);
        }
        totalErrors++;
        totalProcessed++;
      }

      await sleep(DELAY_MS);
    }
  }

  console.log(`\n=== Done: ${totalProcessed} processed, ${totalErrors} errors, ${deferred.size} deferred${stale.size > 0 ? ` (${stale.size} older than ${SOCCER_RETRY_DAYS} days, not read)` : ''} ===`);

  // Best-effort: each (feature, date) recompute call is independently
  // wrapped so one failing (e.g. jinx 401s) never blocks or skips the
  // other (e.g. night-stars), and neither ever fails the backfill run.
  async function recomputeFeature(feature, endpoint, date) {
    try {
      const r = await fetch(`${RELAY}${endpoint}?date=${date}`, {
        method: 'POST',
        headers: { 'X-FIELD-Relay': process.env.RELAY_SHARED_SECRET },
      });
      const body = await r.json().catch(() => ({}));
      console.log(`  [recompute:${feature}] ${date} → HTTP ${r.status} ${JSON.stringify(body).slice(0, 150)}`);
    } catch (err) {
      console.error(`  [recompute-error:${feature}] ${date}: ${err.message}`);
    }
  }

  if (touchedDates.size > 0) {
    console.log(`\n=== Recompute trigger: ${touchedDates.size} date(s) touched ===`);
    for (const date of touchedDates) {
      await recomputeFeature('night_stars', '/analytics/night-stars/recompute', date);
      await recomputeFeature('jinx', '/analytics/jinx/recompute', date);
    }
  }

  if (totalErrors > 0) process.exit(1);
}

main().catch(err => { console.error(err); process.exit(1); });
