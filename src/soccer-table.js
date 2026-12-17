// src/soccer-table.js
//
// League-table context for soccer briefs, across every soccer competition the relay walks.
//
// WHAT IT PRODUCES: one line of facts, e.g.
//   "Domestic league: Fleetwood Town 9th in League Two, 27 pts from 19 games, GD +3 | Everton 13th in the Premier League, 18 pts from 15 games, GD -4"
// appended to the game line every per-game brief is written from (pre-game, live, final). Facts only: a position, points, games
// played, goal difference, and ESPN's own zone note when it carries one. No record triple, no movement, no verdict. The
// FPL context (context-assembler.js, 2026-08-22) found why: "0-0-0 ... stalemate in league standings" is what a model writes
// from a W-D-L triple on a day when every side is 0-0-0, and the table separates sides on points and goal difference.
//
// ADR-002 / Rule 47: a standings position is the commodity fact every data vendor publishes. It is served inside a brief on the
// relay's own cycle, which is the pull-or-scheduled path briefs already take, not an alert.
//
// WHERE THE FACTS COME FROM (read 2026-12-17 from a GitHub runner, scripts/soccer-standings-probe.mjs, 19 competitions, coverage
// printed in its own output): ESPN's /apis/v2/sports/soccer/<slug>/standings.
//   - 14 competitions return a table with entries: eng.1-eng.4, esp.1, ita.1, ger.1, fra.1, usa.1 (two conference groups),
//     eng.trophy (16 groups of 4), uefa.champions / uefa.europa / uefa.europa.conf (one "League Phase" group of 36),
//     fifa.world (12 groups of 4).
//   - 5 return HTTP 200 with no table at all (232 bytes, no `children`): eng.league_cup, eng.fa and the three uefa *_qual.
//     A straight knockout has no table of its own, so for those the context is each side's position in its DOMESTIC league.
//   - Every entry carries a `rank` stat (ENTRIES ARE NOT IN TABLE ORDER in grouped tables, so the array index is never used),
//     the games played, points and goal difference, and `team.id`. `note` is present for the leagues, UEFA and the World Cup,
//     absent for the EFL Trophy. Order of the groups is not the order of the table either.
//   - TEAMS ARE MATCHED BY ESPN TEAM ID, never by name. The EFL Trophy table holds under-21 sides whose shortDisplayName is the
//     senior club's ("Sunderland U21" is short "Sunderland") and whose ids differ (368 Everton, 18776 Everton U21). A name match
//     would put the wrong club's row on a Sunderland brief. The scoreboard's competitor ids equal the standings entry ids
//     (Fleetwood Town 3891, Everton 368, read on both).
//   - The World Cup (fifa.world) is not here: its group tables and brief context already come from WC2026_DB and
//     buildWCTeamContextBlock, and the tournament is not on until 2030.

export const LEAGUE_NAME = {
  'eng.1': 'Premier League', 'eng.2': 'Championship', 'eng.3': 'League One', 'eng.4': 'League Two',
  'esp.1': 'La Liga', 'ita.1': 'Serie A', 'ger.1': 'Bundesliga', 'fra.1': 'Ligue 1', 'usa.1': 'MLS',
};

// How a league reads after "9th in": the article is part of the English name.
const IN_LEAGUE = {
  'eng.1': 'the Premier League', 'eng.2': 'the Championship', 'eng.3': 'League One', 'eng.4': 'League Two',
  'esp.1': 'La Liga', 'ita.1': 'Serie A', 'ger.1': 'the Bundesliga', 'fra.1': 'Ligue 1', 'usa.1': 'MLS',
};

// Competitions that are a table of their own.
const OWN_TABLE = {
  ...LEAGUE_NAME,
  'eng.trophy': 'EFL Trophy group stage',
  'uefa.champions': 'Champions League league phase',
  'uefa.europa': 'Europa League league phase',
  'uefa.europa.conf': 'Conference League league phase',
};

// Competitions with no table: the context is each side's domestic league. The ENGLISH cups look in the four English divisions.
// The three qualifying rounds look in the five big leagues, which is every ESPN league whose clubs enter them that the relay
// has a table for; a club not in any of these gets no line, not a guess.
const ENGLISH = ['eng.1', 'eng.2', 'eng.3', 'eng.4'];
const BIG_FIVE = ['eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1'];
const DOMESTIC_OF = {
  'eng.league_cup': ENGLISH,
  'eng.fa': ENGLISH,
  'uefa.champions_qual': BIG_FIVE,
  'uefa.europa_qual': BIG_FIVE,
  'uefa.europa.conf_qual': BIG_FIVE,
};

/** What a competition needs read: its own table, or the domestic tables to look each club up in. null = not a soccer table competition. */
export function tablePlan(slug) {
  if (OWN_TABLE[slug]) return { kind: 'own', label: OWN_TABLE[slug], slugs: [slug] };
  if (DOMESTIC_OF[slug]) return { kind: 'domestic', label: 'Domestic league', slugs: DOMESTIC_OF[slug] };
  return null;
}

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Parse an ESPN standings payload into groups of entries. Returns [] for anything that is not a table (the table-less cups
 * answer HTTP 200 with a competition header and no `children`).
 *   [{ group, entries: [{ id, name, short, abbr, rank, gp, pts, gd, note }] }]
 */
export function parseTable(json) {
  const groups = Array.isArray(json?.children) && json.children.length
    ? json.children.map((c) => ({ group: c?.name ?? null, entries: c?.standings?.entries ?? [] }))
    : json?.standings?.entries ? [{ group: json?.name ?? null, entries: json.standings.entries }] : [];
  return groups
    .map((g) => ({
      group: g.group,
      entries: (Array.isArray(g.entries) ? g.entries : []).map((e) => {
        const st = Object.fromEntries((e?.stats ?? []).map((s) => [s?.name, s?.value]));
        return {
          id: e?.team?.id != null ? String(e.team.id) : null,
          name: e?.team?.displayName ?? null,
          short: e?.team?.shortDisplayName ?? null,
          abbr: e?.team?.abbreviation ?? null,
          rank: num(st.rank),
          gp: num(st.gamesPlayed),
          pts: num(st.points),
          gd: num(st.pointDifferential),
          note: e?.note?.description ?? null,
        };
      }).filter((x) => x.id),
    }))
    .filter((g) => g.entries.length);
}

const ord = (n) => {
  const teens = n % 100;
  if (teens >= 11 && teens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
};
const norm = (s) => String(s || '').trim().toLowerCase();

/**
 * Find a club in a parsed table. By ESPN team id when the caller has one. By name only when it does not, and then only on an
 * exact match of the full or short name that identifies exactly ONE entry in the table: two candidates is ambiguous, and an
 * ambiguous club gets no line.
 * Returns { group, entry, groups } or null.
 */
export function findEntry(table, team) {
  if (!Array.isArray(table) || !team) return null;
  const hits = [];
  if (team.id != null && String(team.id) !== '') {
    for (const g of table) for (const entry of g.entries) if (entry.id === String(team.id)) hits.push({ group: g.group, entry });
  } else {
    const names = (team.names || []).map(norm).filter(Boolean);
    if (!names.length) return null;
    for (const g of table) for (const entry of g.entries) {
      if ([entry.name, entry.short].map(norm).some((n) => n && names.includes(n))) hits.push({ group: g.group, entry });
    }
  }
  if (hits.length !== 1) return null;
  return { ...hits[0], groups: table.length };
}

/**
 * "9th in League Two, 27 pts from 19 games, GD +3 (Relegation)" — null when the club has no usable row.
 *   inWhere  what follows "9th in" (the domestic league's name), or '' to leave the position bare
 * A table with several groups always names the group, because "4th" alone is ambiguous across sixteen of them.
 */
function describe(hit, inWhere, multiGroup) {
  const { entry, group } = hit;
  if (entry.rank == null || entry.gp == null || entry.pts == null) return null;
  // FPL reports position 0 before a table is computed (context-assembler.js, 2026-08-23: "Everton 0th"). Say what is true.
  if (entry.gp === 0 || entry.rank <= 0) return 'unplaced, no matches played yet';
  const place = multiGroup && group ? `${ord(entry.rank)} in ${group}` : inWhere ? `${ord(entry.rank)} in ${inWhere}` : ord(entry.rank);
  const gd = entry.gd == null ? '' : `, GD ${entry.gd > 0 ? '+' : ''}${entry.gd}`;
  const games = `${entry.gp} game${entry.gp === 1 ? '' : 's'}`;
  const note = entry.note ? ` (${entry.note})` : '';
  return `${place}, ${entry.pts} pt${entry.pts === 1 ? '' : 's'} from ${games}${gd}${note}`;
}

/**
 * The table line for one match, or '' when nothing true can be said.
 *
 *   slug      the competition's ESPN slug (eng.1, eng.league_cup, uefa.champions ...)
 *   home/away { id?, name } the two clubs, home first (the order buildGameLine prints a soccer matchup in)
 *   getTable  async (slug) => parsed table | null. Injected so this module reads nothing itself and a failed read is a null.
 *
 * A club is named in the line only when it was found; one found and one missing gives a one-club line, never a guessed second.
 */
export async function soccerTableFact(slug, home, away, getTable) {
  const plan = tablePlan(slug);
  if (!plan || !home || !away) return '';
  const clubs = [home, away];
  const parts = [];
  if (plan.kind === 'own') {
    const table = await getTable(plan.slugs[0]);
    if (!table) return '';
    const multi = table.length > 1;
    for (const c of clubs) {
      const hit = findEntry(table, { id: c.id, names: [c.name, ...(c.names || [])] });
      const d = hit && describe(hit, '', multi);
      if (d) parts.push(`${c.name} ${d}`);
    }
    return parts.length ? `Table (${plan.label}): ${parts.join(' | ')}` : '';
  }
  // domestic: look each club up in the divisions in order; the first table that holds it is its league
  const tables = await Promise.all(plan.slugs.map(async (s) => [s, await getTable(s)]));
  for (const c of clubs) {
    for (const [s, table] of tables) {
      if (!table) continue;
      const hit = findEntry(table, { id: c.id, names: [c.name, ...(c.names || [])] });
      if (!hit) continue;
      const d = describe(hit, IN_LEAGUE[s], false);
      if (d) parts.push(`${c.name} ${d}`);
      break;
    }
  }
  return parts.length ? `${plan.label}: ${parts.join(' | ')}` : '';
}

/** Memoising reader for one cycle: each slug is fetched at most once, and a failure is remembered as null rather than retried. */
export function tableReader(fetchJson) {
  const memo = new Map();
  return (slug) => {
    if (!memo.has(slug)) {
      memo.set(slug, (async () => {
        try { const j = await fetchJson(slug); const t = j ? parseTable(j) : []; return t.length ? t : null; } catch (_) { return null; }
      })());
    }
    return memo.get(slug);
  };
}
