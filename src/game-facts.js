// The facts of one ESPN scoreboard event that FIELD words, and will serve.
//
// This is the only place the game line's facts are read from an event. src/game-line.js writes its line from the
// object returned here and reads nothing else of the event, so what the line says and what is later served from the
// same object cannot differ. Step 1 of field-laboratory docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md (section 8 of
// docs/CC-CMD-2026-12-14-gio-v1-vertical-slice.md).
//
// An absent value is null, and nothing is defaulted to 0. Three things are passed through exactly as ESPN sent them,
// because the line prints whatever was sent: the period scores, and a probable starter's wins, losses and ERA
// (undefined when not sent).

// ESPN lists a side's leaders on the competitor. Once a football game starts it leaves that list empty and lists them on the game instead, one player per category,
// each naming their team (measured 2026-12-24: NFL and college football, 17 finished games and one in play). A side then has the categories its own player leads, and
// none when it leads none: the other side's figure for a category is not in this feed.
function leaderItems(team, comp) {
  const own = team.leaders || [];
  const teamId = team.team?.id;
  // Only an empty list goes to the game's: a value that is not a list still throws, as before.
  const categories = own.length === 0
    ? (comp.leaders || []).slice(0, 3).map(lg => [lg, lg.leaders?.find(l => teamId && l.team?.id === teamId)])
    : own.slice(0, 3).map(lg => [lg, lg.leaders?.[0]]);
  const items = [];
  for (const [lg, top] of categories) {
    if (top?.displayValue && top?.athlete?.displayName) {
      const cat = lg.shortDisplayName || lg.abbreviation || '';
      items.push({ player: top.athlete.displayName, value: top.displayValue, cat });
    }
  }
  return items;
}

function probableStarter(team) {
  const prob = team.probables?.[0];
  const ath = prob?.athlete;
  if (!ath?.displayName) return null;
  const stats = prob.statistics || [];
  const stat = abbreviation => stats.find(s => s.abbreviation === abbreviation)?.displayValue;
  return { player: ath.displayName, wins: stat('W'), losses: stat('L'), era: stat('ERA') };
}

function teamFacts(team, comp) {
  const recs = Array.isArray(team?.records) ? team.records : [];
  const record = (...types) => recs.find(r => types.includes(String(r?.type || '').toLowerCase()))?.summary || null;
  const rank = team?.curatedRank?.current;
  const abbr = team.team?.abbreviation || '';
  return {
    abbr,
    shortName: team.team?.shortDisplayName || team.team?.abbreviation || '',
    rank: Number.isInteger(rank) && rank >= 1 && rank <= 25 ? rank : null,
    score: team.score ?? null,
    // ESPN sends this only on a match settled on penalties (2 of 2 shootout finishes, none of 123 others, 2026-12-25).
    shootoutScore: Number.isInteger(team.shootoutScore) ? team.shootoutScore : null,
    // Probed 2026-11-28: NBA/NHL/MLB/NFL use 'home'/'road'; CFB uses 'homerecord'/'awayrecord' + 'vsconf'.
    records: {
      total: record('total'),
      home: record('home', 'homerecord'),
      road: record('road', 'awayrecord'),
      conference: record('vsconf'),
    },
    linescores: (Array.isArray(team.linescores) ? team.linescores : []).map(l => l?.displayValue ?? l?.value),
    leaders: leaderItems(team, comp),
    probable: probableStarter(team),
  };
}

// Goals and red cards, or null when the event carries no list at all. An empty list is a list: nothing happened. Each entry names its side by ESPN's team id on the
// entry, which is the team the goal COUNTS FOR (measured 2026-12-23: on an own goal it is the scorer's opponent, 243 of 243); null when it names neither side.
// ESPN lists scored penalty-shootout kicks in the same array with `shootout` true: they are not goals of the match and are left out.
function scoringFacts(comp, home, away) {
  if (!Array.isArray(comp.details)) return null;
  const sideOf = d => {
    const id = d?.team?.id;
    const is = t => id != null && t.team?.id != null && String(t.team.id) === String(id);
    const [side, team] = is(home) ? ['home', home] : is(away) ? ['away', away] : [null, null];
    return { side, teamAbbr: team?.team?.abbreviation || null };
  };
  const goals = [];
  const redCards = [];
  // A second yellow is a 'Yellow Card' entry and then a 'Red Card' entry (read 2026-12-25 on 121 matches), so it is one of each here.
  const yellowCards = [];
  for (const d of comp.details) {
    const typeText = String(d?.type?.text || '');
    const clock = d?.clock?.displayValue || null;
    const player = (Array.isArray(d?.athletesInvolved) ? d.athletesInvolved : [])
      .map(a => a?.shortName || a?.displayName)
      .filter(Boolean)[0] || null;
    if (d?.scoringPlay || /goal/i.test(typeText)) {
      if (!d?.shootout) goals.push({ player, clock, penalty: /penalty/i.test(typeText), ownGoal: /own goal/i.test(typeText), ...sideOf(d) });
    } else if (/red card/i.test(typeText)) {
      redCards.push({ player, clock, ...sideOf(d) });
    } else if (/yellow card/i.test(typeText)) {
      yellowCards.push({ player, clock, ...sideOf(d) });
    }
  }
  return { goals, redCards, yellowCards };
}

function situationFacts(sit) {
  if (!sit) return null;
  return {
    downDistanceText: sit.downDistanceText || null,
    down: sit.down ?? null,
    distance: sit.distance ?? null,
    isRedZone: sit.isRedZone ?? null,
    onFirst: sit.onFirst ?? null,
    onSecond: sit.onSecond ?? null,
    onThird: sit.onThird ?? null,
    balls: sit.balls ?? null,
    strikes: sit.strikes ?? null,
    outs: sit.outs ?? null,
    lastPlay: String(sit.lastPlay?.text || '').trim() || null,
  };
}

// When a source's answer left its origin: HTTP's Date minus Age. Cloudflare rewrites Date on a cached answer and keeps Age (measured 2026-12-25,
// outbox/probe-fetch-time-20261225T152715Z.json: fetched at 15:27:26, read again from the edge as Date 15:27:46, Age 20). Null when either header is unreadable.
export function fetchedAtOf(response) {
  const sent = Date.parse(response?.headers?.get('date'));
  const age = response?.headers?.get('age');
  if (!Number.isFinite(sent) || (age != null && !/^\d+$/.test(age))) return null;
  const seconds = age == null ? 0 : Number(age);
  return new Date(sent - seconds * 1000).toISOString();
}

// ESPN files a canceled or postponed match under state 'post', the state of a finished game, and marks it completed: false (measured 2026-12-02 on a real
// board; scripts/espn-core-mirror.mjs holds the same test). Nothing was played, so nothing is written about it: on 2026-12-02 five MLS third games listed
// as Canceled were each written up with a 0-0 score. An event that says nothing about `completed` is read as before.
export function calledOff(ev) {
  const t = ev?.status?.type?.state ? ev.status.type : ev?.competitions?.[0]?.status?.type;
  return t?.state === 'post' && t.completed === false;
}

// null for an event with no competition, and for individual sports (golf/tennis), which carry more than two
// competitors or competitors without team objects.
export function scoreboardFacts(ev) {
  const comp = ev?.competitions?.[0];
  if (!comp) return null;
  const teams = Array.isArray(comp.competitors) ? comp.competitors : [];
  if (teams.length !== 2 || !teams[0]?.team || !teams[1]?.team) return null;

  const home = teams.find(t => t.homeAway === 'home') || teams[0];
  const away = teams.find(t => t.homeAway === 'away') || teams[1];
  if (!home || !away) return null;

  const odds = Array.isArray(comp.odds) ? comp.odds[0] : null;
  return {
    state: comp.status?.type?.state || null,
    status: comp.status?.type?.description || null,
    clock: comp.status?.displayClock || null,
    period: comp.status?.period ?? null,
    home: teamFacts(home, comp),
    away: teamFacts(away, comp),
    situation: situationFacts(comp.situation),
    scoring: scoringFacts(comp, home, away),
    odds: odds
      ? { details: odds.details || null, overUnder: odds.overUnder ?? null, provider: odds.provider?.name || null }
      : null,
    venue: { name: comp.venue?.fullName || null, indoor: comp.venue?.indoor ?? null },
    broadcast: comp.broadcasts?.[0]?.names?.[0] || null,
    series: comp.series?.summary || comp.series?.type?.text || null,
    round: comp.type?.text || null,
    note: comp.notes?.[0]?.headline || null,
  };
}
