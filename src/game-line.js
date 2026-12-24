// Pure, cross-sport game fact-line builder for FIELD journalism prompts.
//
// Words ONLY what src/game-facts.js reads from the ESPN scoreboard event, adding zero external API calls while
// substantially increasing factual density across every sport/league family:
//   - Universal: honest matchup order (Home v Away for soccer, Away @ Home for
//     North American sports), record splits (total + home/road/vsconf), AP Top-25
//     rank (1..25), period/quarter/inning linescores, pre-game/live odds,
//     event notes, venue + indoor flag, broadcast, series, top-3 season leaders.
//   - Soccer: goal scorers, minutes, penalties, own goals, red cards.
//   - NFL/CFB: live down/distance, red zone, last play.
//   - NBA/WNBA/CBB: quarter/half linescores + live last play.
//   - MLB: probable starting pitchers (W-L, ERA) + live inning/outs/count/bases/last play.
//   - NHL: period linescores (P1-P3, OT/SO) + live last play.
//   - Individual sports (no team / >2 competitors without homeAway): refused (returns null).
//
// Reading and wording are separate on purpose: a field this file needs is added to scoreboardFacts, never read here.
//
// Probed live against ESPN scoreboards 2026-11-28 (NBA, NHL, CFB, EPL, MLS,
// 2026-11-29 scheduled NBA/NFL odds, 2026-11-22 NFL, 2026-09-20 MLB).

import { scoreboardFacts } from './game-facts.js';

const SOCCER_LEAGUES = new Set([
  'EPL', 'MLS', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1',
  'EFL Cup', 'EFL Trophy', 'EFL Championship', 'EFL League One', 'EFL League Two',
  'FA Cup', 'FIFA World Cup', 'Scottish Championship',
  'UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League',
  'UEFA Champions League Qualifying', 'UEFA Europa League Qualifying', 'UEFA Europa Conference League Qualifying',
]);

export function isSoccerLeague(league) {
  return SOCCER_LEAGUES.has(league) || /soccer|liga|ligue|bundesliga|serie a|efl|fa cup|uefa|world cup|mls|epl/i.test(String(league || ''));
}

function rankPrefix(team) {
  const r = team.rank;
  return r ? `#${r} ` : '';
}

function recordSummary(team, isHome, bothSplits = false) {
  const recs = team.records;
  const total = recs.total || '';
  const split = (isHome ? recs.home : recs.road) || '';
  // Ask A8 (i) of docs/CC-CMD-2026-08-23-finality-dimension.md (owner, 2026-12-21): the split this team's line did NOT carry. For the NBA the away
  // team was given only its road record and the home team only its home record, so a brief could say "despite their 6-7 home record" about a
  // team whose road record (the other half of that comparison) was nowhere in the prompt. Probed 2026-12-21 on the NBA scoreboard: 20 of 20
  // competitors carry total, home AND road. Off for every other sport (their lines are byte for byte what they were).
  const other = bothSplits ? ((isHome ? recs.road : recs.home) || '') : '';
  const conf = recs.conference || '';
  const parts = [];
  if (total) parts.push(`${total} season`);
  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);
  if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);
  if (conf) parts.push(`${conf} conf`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

function formatLinescores(first, second, league) {
  const a = first.linescores;
  const b = second.linescores;
  const len = Math.min(a.length, b.length);
  if (len === 0) return '';
  const unit = league === 'NHL' ? 'P' : league === 'MLB' ? 'Inn' : 'Q';
  // Keep MLB innings compact by showing total + last 3 scoring frames if >6 innings, else all frames.
  const pairs = [];
  for (let i = 0; i < len; i++) {
    const v1 = a[i];
    const v2 = b[i];
    if (v1 !== undefined && v2 !== undefined) pairs.push(`${v1}-${v2}`);
  }
  if (!pairs.length) return '';
  if (unit === 'Inn' && pairs.length > 9) {
    return `Innings 1-${pairs.length}: ${pairs.slice(-4).join(', ')}`;
  }
  return `${unit}1-${unit}${pairs.length}: ${pairs.join(', ')}`;
}

// The team is named after the player by its short name. An own goal's side is the team it counts for, not the scorer's, so it is worded apart.
function formatSoccerDetails(scoring, home, away) {
  if (!scoring) return '';
  const nameOf = e => (e.side === 'home' ? home.shortName : e.side === 'away' ? away.shortName : '') || null;
  const piece = e => {
    const team = nameOf(e);
    if (e.ownGoal && team) return `${[e.player, e.clock].filter(Boolean).join(' ')} (OG, for ${team})`.trim();
    const who = team ? (e.player ? `${e.player} (${team})` : team) : e.player;
    const tag = e.penalty ? ' (pen)' : e.ownGoal ? ' (OG)' : '';
    return ([who, e.clock].filter(Boolean).join(' ') + tag).trim();
  };
  const goals = scoring.goals.map(piece).filter(Boolean);
  const reds = scoring.redCards.map(piece).filter(Boolean);
  const out = [];
  if (goals.length) out.push(`Goals: ${goals.slice(0, 8).join(', ')}`);
  if (reds.length) out.push(`Red cards: ${reds.slice(0, 4).join(', ')}`);
  return out.join(' · ');
}

function formatSituation(facts, league) {
  if (facts.state !== 'in') return '';
  const sit = facts.situation;
  const parts = [];
  const clock = facts.clock || '';
  const period = facts.period;
  if (clock || period) {
    const pLabel = league === 'MLB' ? (period ? `Inn ${period}` : '') : (period ? `P${period}` : '');
    parts.push([clock, pLabel].filter(Boolean).join(' '));
  }
  if (sit) {
    // At half time ESPN still sends the last down and distance.
    const halfTime = facts.status === 'Halftime';
    if (!halfTime && sit.downDistanceText) {
      parts.push(sit.downDistanceText + (sit.isRedZone ? ' [red zone]' : ''));
    } else if (!halfTime && Number.isInteger(sit.down) && sit.down >= 1 && Number.isInteger(sit.distance) && sit.distance >= 1) {
      parts.push(`${sit.down} & ${sit.distance}` + (sit.isRedZone ? ' [red zone]' : ''));
    }
    if (league === 'MLB') {
      const bases = [sit.onFirst && '1st', sit.onSecond && '2nd', sit.onThird && '3rd'].filter(Boolean);
      const count = (sit.balls != null && sit.strikes != null) ? `${sit.balls}-${sit.strikes}` : '';
      const outs = sit.outs != null ? `${sit.outs} out` : '';
      const mlbState = [outs, count && `${count} count`, bases.length ? `on ${bases.join('/')}` : ''].filter(Boolean).join(', ');
      if (mlbState) parts.push(mlbState);
    }
    const lastText = sit.lastPlay || '';
    if (lastText) parts.push(`Last play: ${lastText.slice(0, 110)}`);
  }
  return parts.filter(Boolean).join(' — ');
}

function formatOdds(o) {
  if (!o) return '';
  const bits = [];
  if (o.details) bits.push(String(o.details));
  if (o.overUnder != null) bits.push(`O/U ${o.overUnder}`);
  if (!bits.length) return '';
  const prov = o.provider ? ` (${o.provider})` : '';
  return `Line${prov}: ${bits.join(', ')}`;
}

// ── The leaders of a game, as data and as the prompt's line ─────────────────────────────────────
// CC-CMD-2026-08-23-finality-dimension, ask A3 stage 2 (owner, 2026-12-18). The prompt's
// `Season leaders:` / `Game leaders:` line is the only place the model is told which number is
// a season figure and which a game figure, and until now it was built as a string and thrown
// away, so nothing could later ask whether the brief kept that label. One extractor and one
// renderer serve both the line and the record that judges the brief against it, so the two
// cannot disagree about what the prompt said. The line itself must not move: the golden file
// scripts/fixtures/game-line-leaders-golden.json holds the lines the unchanged function wrote
// for 48 real scoreboard events and scripts/check-figure-window-record.mjs requires them byte for byte.
//
// ESPN serves a leader's value as a display string and the window is not in the number. The
// `state` decides the label (pre -> Season, anything else -> Game); the live scoreboard read of
// 2026-12-18 (48 events) showed NHL pre-game values are season totals and in-play and post-game
// values are the game's.
// `first` and `second` are team facts (scoreboardFacts), in the order the line names them.
export function leadersOfTeams(first, second) {
  const groups = [];
  for (const team of [first, second]) {
    const abbr = team.abbr;
    if (team.leaders.length) groups.push({ abbr, items: team.leaders });
  }
  return groups;
}
export const renderLeaderItem = it => `${it.player} ${it.value}${it.cat ? ' ' + it.cat : ''}`.trim();
export const renderLeaderGroups = groups => groups.map(g => `${g.abbr}: ${g.items.map(renderLeaderItem).join(', ')}`);

// buildGameLine, plus the leaders it rendered: { line, leaders } where leaders is null when the
// line carries none, else { window: 'Season'|'Game', groups, text } and `text` is the exact
// segment inside `line`. buildGameLine below is this function's `line`.
export function buildGameLineParts(ev, league) {
  const facts = scoreboardFacts(ev);
  if (!facts) return null;
  const { home, away } = facts;

  const homeName = `${rankPrefix(home)}${home.shortName}`.trim();
  const awayName = `${rankPrefix(away)}${away.shortName}`.trim();
  const homeScore = home.score ?? '';
  const awayScore = away.score ?? '';
  const status = facts.status || '';
  const state = facts.state || '';
  const broadcast = facts.broadcast || String(league || '').toUpperCase();

  const venueName = facts.venue.name || '';
  const indoorFlag = facts.venue.indoor ? ' [indoor]' : '';

  const seriesSummary = facts.series || '';
  const noteHeadline = facts.note || '';
  const roundName = facts.round || noteHeadline;
  const series = [roundName, seriesSummary].filter(Boolean).join(' — ') || seriesSummary;

  const soccer = isSoccerLeague(league);
  const first = soccer ? home : away;
  const second = soccer ? away : home;
  const bothSplits = league === 'NBA';
  const firstLabel = `${soccer ? homeName : awayName}${recordSummary(first, soccer, bothSplits)}${state !== 'pre' && (soccer ? homeScore : awayScore) !== '' ? ' ' + (soccer ? homeScore : awayScore) : ''}`.trim();
  const secondLabel = `${soccer ? awayName : homeName}${recordSummary(second, !soccer, bothSplits)}${state !== 'pre' && (soccer ? awayScore : homeScore) !== '' ? ' ' + (soccer ? awayScore : homeScore) : ''}`.trim();
  const matchup = soccer ? `${firstLabel} v ${secondLabel}` : `${firstLabel} @ ${secondLabel}`;

  // Top 3 leader categories per team (ESPN serves season averages pre-game and in-game box leaders during/after play).
  const leaderGroups = leadersOfTeams(first, second);
  const leaders = leaderGroups.length
    ? { window: state === 'pre' ? 'Season' : 'Game', groups: leaderGroups }
    : null;
  if (leaders) leaders.text = `${leaders.window} leaders: ${renderLeaderGroups(leaderGroups).join(' · ')}`;

  // Probable starting pitchers (MLB) / projected goalies (NHL).
  const probables = [];
  for (const team of [away, home]) {
    if (!team.probable) continue;
    const { player, wins, losses, era } = team.probable;
    const teamAbbr = team.abbr;
    const recStr = (wins !== undefined && losses !== undefined && era !== undefined)
      ? `${wins}-${losses}, ${era} ERA`
      : era ? `${era} ERA` : '';
    probables.push(recStr ? `${player} (${teamAbbr}, ${recStr})` : `${player} (${teamAbbr})`);
  }

  const parts = [matchup, status];
  const situation = formatSituation(facts, league);
  if (situation) parts.push(`Live: ${situation}`);
  if (state === 'in' || state === 'post') {
    const ls = formatLinescores(first, second, league);
    if (ls) parts.push(ls);
  }
  if (soccer) {
    const details = formatSoccerDetails(facts.scoring, home, away);
    if (details) parts.push(details);
  }
  const odds = formatOdds(facts.odds);
  if (odds) parts.push(odds);
  if (venueName) parts.push(`${venueName}${indoorFlag}`);
  parts.push(broadcast);
  if (series) parts.push(series);
  else if (noteHeadline) parts.push(noteHeadline);
  if (leaders) parts.push(leaders.text);
  if (probables.length) parts.push(`Probables: ${probables.join(', ')}`);

  return { line: parts.filter(Boolean).join(' · '), leaders };
}

export function buildGameLine(ev, league) {
  return buildGameLineParts(ev, league)?.line ?? null;
}

/**
 * Inflection-point context hash for per-game journalism dedup.
 * - Scheduled ('pre') and Final ('post'): hashes exact status + scores so pre-game
 *   and final recaps fire promptly and once.
 * - Live ('in'): hashes status + period + leader + margin bucket (every 10 pts for
 *   NBA/CFB/CBB/NFL, every 2 runs/goals for MLB/NHL/soccer) so live briefs update on
 *   period breaks, lead changes, and scoring runs instead of re-burning tokens on every basket.
 */
export function computeLiveGameHash(ev, league) {
  const comp = ev?.competitions?.[0];
  const state = comp?.status?.type?.state || '';
  const desc = comp?.status?.type?.description || '';
  const period = comp?.status?.period ?? 0;
  const teams = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const s0 = Number(teams[0]?.score ?? 0);
  const s1 = Number(teams[1]?.score ?? 0);
  let key;
  if (state === 'in') {
    const leader = s0 === s1 ? 'T' : s0 > s1 ? '0' : '1';
    const step = (isSoccerLeague(league) || league === 'NHL' || league === 'MLB') ? 2 : 10;
    const marginBucket = Math.floor(Math.abs(s0 - s1) / step);
    const totalBucket = Math.floor((s0 + s1) / (step * 2));
    key = `${ev?.id}|in|${desc}|P${period}|${leader}|m${marginBucket}|t${totalBucket}`;
  } else {
    key = `${ev?.id}|${desc}|${teams.map(c => c?.score ?? '').join('|')}`;
  }
  return key.split('').reduce((h, c) => (Math.imul(31, h) + c.charCodeAt(0)) | 0, 0).toString(16);
}
