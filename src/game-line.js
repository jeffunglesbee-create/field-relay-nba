// Pure, cross-sport game fact-line builder for FIELD journalism prompts.
//
// Reads ONLY fields already present on the ESPN scoreboard event (`ev`), adding
// zero external API calls while substantially increasing factual density across
// every sport/league family:
//   - Universal: honest matchup order (Home v Away for soccer, Away @ Home for
//     North American sports), record splits (total + home/road/vsconf), AP Top-25
//     curatedRank (1..25), period/quarter/inning linescores, pre-game/live odds,
//     event notes, venue + indoor flag, broadcast, series, top-3 season leaders.
//   - Soccer: `comp.details` goal scorers, minutes, penalties, own goals, red cards.
//   - NFL/CFB: live `comp.situation` (down/distance, yardLine, isRedZone, lastPlay).
//   - NBA/WNBA/CBB: quarter/half linescores + live `lastPlay.text`.
//   - MLB: probable starting pitchers (W-L, ERA) + live inning/outs/count/bases/lastPlay.
//   - NHL: period linescores (P1-P3, OT/SO) + live `lastPlay.text`.
//   - Individual sports (no team / >2 competitors without homeAway): refused (returns null).
//
// Probed live against ESPN scoreboards 2026-11-28 (NBA, NHL, CFB, EPL, MLS,
// 2026-11-29 scheduled NBA/NFL odds, 2026-11-22 NFL, 2026-09-20 MLB).

const SOCCER_LEAGUES = new Set([
  'EPL', 'MLS', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1',
  'EFL Cup', 'EFL Trophy', 'EFL Championship', 'EFL League One', 'EFL League Two',
  'FA Cup', 'FIFA World Cup',
  'UEFA Champions League', 'UEFA Europa League', 'UEFA Europa Conference League',
  'UEFA Champions League Qualifying', 'UEFA Europa League Qualifying', 'UEFA Europa Conference League Qualifying',
]);

export function isSoccerLeague(league) {
  return SOCCER_LEAGUES.has(league) || /soccer|liga|ligue|bundesliga|serie a|efl|fa cup|uefa|world cup|mls|epl/i.test(String(league || ''));
}

function rankPrefix(team) {
  const r = team?.curatedRank?.current;
  return Number.isInteger(r) && r >= 1 && r <= 25 ? `#${r} ` : '';
}

function recordSummary(team, isHome, bothSplits = false) {
  const recs = Array.isArray(team?.records) ? team.records : [];
  const find = (...types) => recs.find(r => types.includes(String(r?.type || '').toLowerCase()))?.summary || '';
  const total = find('total');
  // Probed 2026-11-28: NBA/NHL/MLB/NFL use 'home'/'road'; CFB uses 'homerecord'/'awayrecord' + 'vsconf'.
  const split = isHome ? find('home', 'homerecord') : find('road', 'awayrecord');
  // Ask A8 (i) of docs/CC-CMD-2026-08-23-finality-dimension.md (owner, 2026-12-21): the split this team's line did NOT carry. For the NBA the away
  // team was given only its road record and the home team only its home record, so a brief could say "despite their 6-7 home record" about a
  // team whose road record (the other half of that comparison) was nowhere in the prompt. Probed 2026-12-21 on the NBA scoreboard: 20 of 20
  // competitors carry total, home AND road. Off for every other sport (their lines are byte for byte what they were).
  const other = bothSplits ? (isHome ? find('road', 'awayrecord') : find('home', 'homerecord')) : '';
  const conf = find('vsconf');
  const parts = [];
  if (total) parts.push(`${total} season`);
  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);
  if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);
  if (conf) parts.push(`${conf} conf`);
  return parts.length ? ` (${parts.join(', ')})` : '';
}

function formatLinescores(first, second, league) {
  const a = Array.isArray(first?.linescores) ? first.linescores : [];
  const b = Array.isArray(second?.linescores) ? second.linescores : [];
  const len = Math.min(a.length, b.length);
  if (len === 0) return '';
  const unit = league === 'NHL' ? 'P' : league === 'MLB' ? 'Inn' : 'Q';
  // Keep MLB innings compact by showing total + last 3 scoring frames if >6 innings, else all frames.
  const pairs = [];
  for (let i = 0; i < len; i++) {
    const v1 = a[i]?.displayValue ?? a[i]?.value;
    const v2 = b[i]?.displayValue ?? b[i]?.value;
    if (v1 !== undefined && v2 !== undefined) pairs.push(`${v1}-${v2}`);
  }
  if (!pairs.length) return '';
  if (unit === 'Inn' && pairs.length > 9) {
    return `Innings 1-${pairs.length}: ${pairs.slice(-4).join(', ')}`;
  }
  return `${unit}1-${unit}${pairs.length}: ${pairs.join(', ')}`;
}

function formatSoccerDetails(comp) {
  const details = Array.isArray(comp?.details) ? comp.details : [];
  if (!details.length) return '';
  const goals = [];
  const reds = [];
  for (const d of details) {
    const typeText = String(d?.type?.text || '');
    const clock = d?.clock?.displayValue || '';
    const who = (Array.isArray(d?.athletesInvolved) ? d.athletesInvolved : [])
      .map(a => a?.shortName || a?.displayName)
      .filter(Boolean)[0] || '';
    if (d?.scoringPlay || /goal/i.test(typeText)) {
      const tag = /penalty/i.test(typeText) ? ' (pen)' : /own goal/i.test(typeText) ? ' (OG)' : '';
      const piece = [who, clock].filter(Boolean).join(' ') + tag;
      if (piece.trim()) goals.push(piece.trim());
    } else if (/red card/i.test(typeText)) {
      const piece = [who, clock].filter(Boolean).join(' ');
      if (piece.trim()) reds.push(piece.trim());
    }
  }
  const out = [];
  if (goals.length) out.push(`Goals: ${goals.slice(0, 8).join(', ')}`);
  if (reds.length) out.push(`Red cards: ${reds.slice(0, 4).join(', ')}`);
  return out.join(' · ');
}

function formatSituation(comp, league) {
  const state = comp?.status?.type?.state;
  if (state !== 'in') return '';
  const sit = comp?.situation;
  const parts = [];
  const clock = comp?.status?.displayClock || '';
  const period = comp?.status?.period;
  if (clock || period) {
    const pLabel = league === 'MLB' ? (period ? `Inn ${period}` : '') : (period ? `P${period}` : '');
    parts.push([clock, pLabel].filter(Boolean).join(' '));
  }
  if (sit) {
    if (sit.downDistanceText) {
      parts.push(sit.downDistanceText + (sit.isRedZone ? ' [red zone]' : ''));
    } else if (Number.isInteger(sit.down) && sit.down >= 1 && Number.isInteger(sit.distance) && sit.distance >= 1) {
      parts.push(`${sit.down} & ${sit.distance}` + (sit.isRedZone ? ' [red zone]' : ''));
    }
    if (league === 'MLB') {
      const bases = [sit.onFirst && '1st', sit.onSecond && '2nd', sit.onThird && '3rd'].filter(Boolean);
      const count = (sit.balls != null && sit.strikes != null) ? `${sit.balls}-${sit.strikes}` : '';
      const outs = sit.outs != null ? `${sit.outs} out` : '';
      const mlbState = [outs, count && `${count} count`, bases.length ? `on ${bases.join('/')}` : ''].filter(Boolean).join(', ');
      if (mlbState) parts.push(mlbState);
    }
    const lastText = String(sit.lastPlay?.text || '').trim();
    if (lastText) parts.push(`Last play: ${lastText.slice(0, 110)}`);
  }
  return parts.filter(Boolean).join(' — ');
}

function formatOdds(comp) {
  const o = Array.isArray(comp?.odds) ? comp.odds[0] : null;
  if (!o) return '';
  const bits = [];
  if (o.details) bits.push(String(o.details));
  if (o.overUnder != null) bits.push(`O/U ${o.overUnder}`);
  if (!bits.length) return '';
  const prov = o.provider?.name ? ` (${o.provider.name})` : '';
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
export function leadersOfTeams(first, second) {
  const groups = [];
  for (const team of [first, second]) {
    const abbr = team.team?.abbreviation || '';
    const items = [];
    for (const lg of (team.leaders || []).slice(0, 3)) {
      const top = lg.leaders?.[0];
      if (top?.displayValue && top?.athlete?.displayName) {
        const cat = lg.shortDisplayName || lg.abbreviation || '';
        items.push({ player: top.athlete.displayName, value: top.displayValue, cat });
      }
    }
    if (items.length) groups.push({ abbr, items });
  }
  return groups;
}
export const renderLeaderItem = it => `${it.player} ${it.value}${it.cat ? ' ' + it.cat : ''}`.trim();
export const renderLeaderGroups = groups => groups.map(g => `${g.abbr}: ${g.items.map(renderLeaderItem).join(', ')}`);

// buildGameLine, plus the leaders it rendered: { line, leaders } where leaders is null when the
// line carries none, else { window: 'Season'|'Game', groups, text } and `text` is the exact
// segment inside `line`. buildGameLine below is this function's `line`.
export function buildGameLineParts(ev, league) {
  const comp = ev?.competitions?.[0];
  if (!comp) return null;
  const teams = Array.isArray(comp.competitors) ? comp.competitors : [];
  // Individual sports (golf/tennis) carry >2 competitors or athlete-only competitors without team objects.
  if (teams.length !== 2 || !teams[0]?.team || !teams[1]?.team) return null;

  const home = teams.find(t => t.homeAway === 'home') || teams[0];
  const away = teams.find(t => t.homeAway === 'away') || teams[1];
  if (!home || !away) return null;

  const homeName = `${rankPrefix(home)}${home.team?.shortDisplayName || home.team?.abbreviation || ''}`.trim();
  const awayName = `${rankPrefix(away)}${away.team?.shortDisplayName || away.team?.abbreviation || ''}`.trim();
  const homeScore = home.score ?? '';
  const awayScore = away.score ?? '';
  const status = comp.status?.type?.description || '';
  const state = comp.status?.type?.state || '';
  const broadcast = comp.broadcasts?.[0]?.names?.[0] || String(league || '').toUpperCase();

  const venueName = comp.venue?.fullName || '';
  const indoorFlag = comp.venue?.indoor ? ' [indoor]' : '';

  const seriesSummary = comp.series?.summary || comp.series?.type?.text || '';
  const noteHeadline = comp.notes?.[0]?.headline || '';
  const roundName = comp.type?.text || noteHeadline;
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
    const prob = team.probables?.[0];
    const ath = prob?.athlete;
    if (!ath?.displayName) continue;
    const stats = prob.statistics || [];
    const wins = stats.find(s => s.abbreviation === 'W')?.displayValue;
    const losses = stats.find(s => s.abbreviation === 'L')?.displayValue;
    const era = stats.find(s => s.abbreviation === 'ERA')?.displayValue;
    const teamAbbr = team.team?.abbreviation || '';
    const recStr = (wins !== undefined && losses !== undefined && era !== undefined)
      ? `${wins}-${losses}, ${era} ERA`
      : era ? `${era} ERA` : '';
    probables.push(recStr ? `${ath.displayName} (${teamAbbr}, ${recStr})` : `${ath.displayName} (${teamAbbr})`);
  }

  const parts = [matchup, status];
  const situation = formatSituation(comp, league);
  if (situation) parts.push(`Live: ${situation}`);
  if (state === 'in' || state === 'post') {
    const ls = formatLinescores(first, second, league);
    if (ls) parts.push(ls);
  }
  if (soccer) {
    const details = formatSoccerDetails(comp);
    if (details) parts.push(details);
  }
  const odds = formatOdds(comp);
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
