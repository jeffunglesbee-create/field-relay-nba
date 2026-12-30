/**
 * gio-r2-depth.js — Pass 2 R2 depth for GIO journalism (`field.gio.player.v1` + soccer process/fault-line checks).
 *
 * Pull-only, read-only over R2 `FIELD_DATA` (`bsd/<sport>/<bsd_event_id>/{lineups,incidents,stats}.json`)
 * and D1 `ARCHIVE_DB` (`regular_season_games`).
 *
 * Mirrors `field-laboratory/src/PlayerRun.fs` + `Change.fs` + `ArchiveBrief.fs`:
 *   - Confirmed lineups + full-time (`FT`) period marker required; unreadable matches are left out and named in `limits`.
 *   - Own goals excluded from goals; own goals and shootout kicks excluded from shot counts (src/shot-figures.js); minutes capped at 90.
 *   - Recent change detection compares the last 5 appearances against earlier ones (minutes >= 20, bookings >= 30 pts).
 *   - Process vs. scoreboard flags sharp xG / shot-share divergence from the final result as `inferred` with finishing/goalkeeping
 *     variance named as an open `alternative`.
 *
 * SERVED (read from the bucket, verified on real captures): `bsdR2PrefixForSport`, `analyzeSoccerProcessFromR2` (stats.json),
 * `computeR2FaultLines` (incidents.json) and `loadSoccerR2Enrichment`, called by `GET /v2/gio/journalism`; the player run
 * (`parsePlayerMatchLine`, `analyzePlayerRun`, `loadPlayerRunFromArchive`, `selectKeyActorIdsFromIncidents`), which fills that route's
 * `actorMemory`; and `handleV2GioPlayerRoute`, routed as `GET /v2/gio/player`.
 *
 * The player run was held back from 2026-12-27 until `bsd/<prefix>/<bsd_event_id>/lineups.json` was written
 * (docs/CC-CMD-2026-12-27-bsd-lineups-capture.md: runner 12-28, hourly lane 12-29). What it will not say:
 *   - anything from a stored copy the hourly finalize pass has not replaced (`final: 'true'`), so a match can be missing for a while;
 *   - that a player was absent, unused or played to the end where the provider's own sheet or substitutions leave that unknown (its null ids);
 *   - anything about a match before the player is first on that club's sheet.
 * `GET /v2/gio/player` has no client of its own: field-tonight reads the same run through `actorMemory`.
 */

const PLAYER_MIN_APPEARANCES = 5;
const CHANGE_RECENT_WINDOW = 5;
const MINUTES_MOVE_BAR = 20;
const BOOKING_SHARE_MOVE_BAR = 0.30;
const PROCESS_MIN_SHOTS = 10;
const PROCESS_XG_GAP_BAR = 0.75;
const DISCIPLINE_MIN_MATCHES = 5;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

import { countsAsShot, disagreesWithScore } from './shot-figures.js';

const norm = (s) => String(s ?? '').trim().toLowerCase();

const possessive = (name) => (/s$/i.test(String(name)) ? `${name}'` : `${name}'s`);

const finite = (v) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null;
};

const toIsoUtc = (stamp) => {
  const v = String(stamp ?? '').trim();
  const m = v.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/);
  return m ? `${m[1]}T${m[2]}Z` : v;
};

function sourceRef(provider, from, field, fetchedAt) {
  return { provider, from, field, fetchedAt: toIsoUtc(fetchedAt) };
}

/** Map a D1/V2 sport key to the R2 `bsd/<prefix>/` folder name. */
export function bsdR2PrefixForSport(sport) {
  const s = norm(sport);
  const MAP = {
    epl: 'epl',
    'eng.1': 'epl',
    eflchamp: 'eflchamp',
    'eng.2': 'eflchamp',
    eflcup: 'eflcup',
    laliga: 'laliga',
    'esp.1': 'laliga',
    bundesliga: 'bundesliga',
    'ger.1': 'bundesliga',
    seriea: 'seriea',
    'ita.1': 'seriea',
    ligue1: 'ligue1',
    'fra.1': 'ligue1',
    mls: 'mls',
    'usa.1': 'mls',
    ucl: 'ucl',
    europa: 'europa',
    conference: 'conference',
    wc26: 'wc26',
    // The archive's `sport` column holds a competition's DISPLAY LABEL, not a key: D1 regular_season_games on 2026-12-27 has 14 labels with a BSD id, and
    // only 'EPL', 'MLS' and 'Bundesliga' lowercase to a key above. Each entry below was measured: the prefix is the one whose bucket holds that label's
    // newest finalized matches (6 per label, 84 matches; outbox/gio-r2-prefix-by-label-probe-2026-12-27.out). The two qualifying rounds that share a
    // prefix with their main competition were measured there too ('ucl' and 'europa' hold them). 'uefa europa conference league qualifying' is NOT
    // listed: 0 of its 6 newest matches are in the bucket under any prefix, so it answers null (not_applicable) rather than a guess.
    'la liga': 'laliga',
    'serie a': 'seriea',
    'ligue 1': 'ligue1',
    'efl championship': 'eflchamp',
    'efl cup': 'eflcup',
    'uefa champions league': 'ucl',
    'uefa champions league qualifying': 'ucl',
    'uefa europa league': 'europa',
    'uefa europa league qualifying': 'europa',
    'uefa europa conference league': 'conference',
  };
  return MAP[s] || null;
}

// ── 1. R2 BSD Player Run (mirrors PlayerRun.fs + Change.fs) ──────────────────

function isConfirmedLineups(body) {
  if (!body || typeof body !== 'object') return false;
  const status = norm(body.lineup_status ?? body.status);
  if (status === 'confirmed') return true;
  if (body.confirmed === true) return true;
  return false;
}

function hasFullTimeMarker(incidentsBody) {
  const list = Array.isArray(incidentsBody?.incidents) ? incidentsBody.incidents : null;
  if (!list) return false;
  return list.some((e) => norm(e?.type) === 'period' && String(e?.text ?? '').trim().toUpperCase() === 'FT' && e?.is_live !== true);
}

function extractPlayersFromSide(sideObj) {
  if (!sideObj || typeof sideObj !== 'object') return { starters: [], subs: [] };
  const starters = Array.isArray(sideObj.players) ? sideObj.players : (Array.isArray(sideObj.startXI) ? sideObj.startXI : []);
  const subs = Array.isArray(sideObj.substitutes) ? sideObj.substitutes : (Array.isArray(sideObj.bench) ? sideObj.bench : []);
  return { starters, subs };
}

function playerIdOf(entry) {
  const id = finite(entry?.id ?? entry?.player?.id ?? entry?.player_id);
  return id !== null ? id : null;
}

function playerNameOf(entry) {
  const n = entry?.short_name ?? entry?.name ?? entry?.player?.short_name ?? entry?.player?.name;
  return n ? String(n).trim() : null;
}

/**
 * Parse one match's BSD lineups + incidents JSON into a single player match line.
 * Returns `{ ok: true, line }` or `{ ok: false, reason }` (never counts unread matches as missed).
 */
export function parsePlayerMatchLine({ day, playerId, side, lineups, incidents, fetchedAt }) {
  const pid = finite(playerId);
  if (pid === null) return { ok: false, reason: 'invalid player id' };
  if (!incidents || !Array.isArray(incidents.incidents)) {
    return { ok: false, reason: 'its match events did not decode' };
  }
  if (!isConfirmedLineups(lineups)) {
    return { ok: false, reason: 'its lineups are not confirmed' };
  }
  if (!hasFullTimeMarker(incidents)) {
    return { ok: false, reason: 'its record does not reach full time' };
  }

  const events = incidents.incidents;
  const sheets = {
    home: extractPlayersFromSide(lineups.home ?? lineups.lineups?.home),
    away: extractPlayersFromSide(lineups.away ?? lineups.lineups?.away),
  };
  // `side` is the club's side in this match, so a player is never counted for the club they played against.
  const sides = side === 'home' || side === 'away' ? [side] : ['home', 'away'];

  const isMine = (p) => playerIdOf(p) === pid;
  const starterSide = sides.find((s) => sheets[s].starters.some(isMine)) || null;
  const benchSide = starterSide ? null : (sides.find((s) => sheets[s].subs.some(isMine)) || null);
  const mySide = starterSide || benchSide;
  const foundEntry = mySide ? [...sheets[mySide].starters, ...sheets[mySide].subs].find(isMine) : null;

  const cameOnEv = events.find((e) => norm(e?.type) === 'substitution' && finite(e?.player_in_id) === pid);
  const subOffEv = events.find((e) => norm(e?.type) === 'substitution' && finite(e?.player_out_id) === pid);
  const cards = events.filter((e) => norm(e?.type) === 'card' && finite(e?.player_id) === pid);
  const dismissal = cards.find((e) => {
    const c = norm(e?.card_type);
    return c === 'red' || c === 'yellowred';
  });
  const goals = events.filter(
    (e) => norm(e?.type) === 'goal' && finite(e?.player_id) === pid && norm(e?.goal_type) !== 'owngoal'
  ).length;

  // The provider lists some players with no id (3 of 40 matches read on 2026-12-27), so what cannot be known is not said (CC-CMD rule 6a).
  if (!mySide) {
    const named = events.some((e) => ['card', 'goal', 'substitution'].includes(norm(e?.type))
      && [e?.player_id, e?.player_in_id, e?.player_out_id].some((v) => finite(v) === pid));
    if (named) return { ok: false, reason: 'the match events name them but the team sheet does not' };
    if (sides.some((s) => [...sheets[s].starters, ...sheets[s].subs].some((p) => playerIdOf(p) === null))) {
      return { ok: false, reason: 'the team sheet has an unnamed player, so their absence cannot be confirmed' };
    }
  }
  const blindSub = (field) => events.some((e) => norm(e?.type) === 'substitution' && finite(e?.[field]) === null
    && (typeof e.is_home !== 'boolean' || e.is_home === (mySide === 'home')));
  if (benchSide && !cameOnEv && blindSub('player_in_id')) {
    return { ok: false, reason: 'a substitution on their side does not say who came on' };
  }
  if ((starterSide || (benchSide && cameOnEv)) && !subOffEv && !dismissal && blindSub('player_out_id')) {
    return { ok: false, reason: 'a substitution on their side does not say who went off' };
  }

  let part = 'absent';
  let cameOnAt = null;
  let absentReason = null;
  let listed = Boolean(mySide);

  if (starterSide) {
    part = 'started';
  } else if (benchSide) {
    if (cameOnEv && finite(cameOnEv.minute) !== null) {
      part = 'came_on';
      cameOnAt = finite(cameOnEv.minute);
    } else {
      part = 'unused';
    }
  } else {
    const uEntry = sides
      .flatMap((s) => (Array.isArray(lineups.unavailable_players?.[s]) ? lineups.unavailable_players[s] : []))
      .find(isMine);
    listed = Boolean(uEntry);
    absentReason = uEntry?.reason ? String(uEntry.reason).trim() : null;
  }

  const leftAt = dismissal && finite(dismissal.minute) !== null
    ? finite(dismissal.minute)
    : (subOffEv && finite(subOffEv.minute) !== null ? finite(subOffEv.minute) : null);

  const until = Math.min(90, leftAt !== null ? leftAt : 90);
  let minutes = 0;
  if (part === 'started') minutes = until;
  else if (part === 'came_on') minutes = Math.max(0, until - (cameOnAt ?? 0));

  return {
    ok: true,
    line: {
      day: String(day ?? '').slice(0, 10),
      playerName: foundEntry ? playerNameOf(foundEntry) : null,
      part,
      listed,
      cameOnAt,
      leftAt,
      minutes,
      booked: cards.length > 0,
      sentOff: Boolean(dismissal),
      goals,
      absentReason,
      fetchedAt: toIsoUtc(fetchedAt),
    },
  };
}

/**
 * Analyze one player's archived match lines and produce a nimble, click-for-claim `field.gio.player.v1` object.
 */
export function analyzePlayerRun({ playerId, playerName, teamName, sport, league, matchRecords, assembledAt }) {
  const parsed = matchRecords.map((rec) => {
    const day = String(rec.day ?? '').slice(0, 10);
    if (rec.skip) return { ok: false, reason: rec.skip, day };
    const res = parsePlayerMatchLine({
      day: rec.day,
      playerId,
      side: rec.side,
      lineups: rec.lineups,
      incidents: rec.incidents,
      fetchedAt: rec.fetchedAt || assembledAt,
    });
    return { ...res, day };
  });

  // The run starts where the player is first on the club's sheet (playing, on the bench or listed unavailable): an earlier match may be from before they joined.
  const lines = parsed.filter((r) => r.ok).map((r) => r.line).sort((a, b) => a.day.localeCompare(b.day));
  const first = lines.findIndex((l) => l.listed);
  const readable = first === -1 ? [] : lines.slice(first);
  const unread = parsed.filter((r) => !r.ok && (readable.length === 0 || r.day >= readable[0].day));

  if (readable.length === 0) {
    return {
      schema: 'field.gio.player.v1',
      status: 'unavailable',
      reason: lines.length ? 'not on any team sheet that could be read' : 'none of these archived matches could be read',
      playerId: finite(playerId),
      playerName: playerName || null,
      team: teamName,
      sport: norm(sport),
      league: league || String(sport || '').toUpperCase(),
      provenance: { assembledAt: toIsoUtc(assembledAt), unreadableMatches: unread.length },
    };
  }

  const resolvedName = playerName || readable.find((l) => l.playerName)?.playerName || `Player ${playerId}`;
  const appearances = readable.filter((l) => l.part === 'started' || l.part === 'came_on');

  if (appearances.length < PLAYER_MIN_APPEARANCES) {
    return {
      schema: 'field.gio.player.v1',
      status: 'insufficient',
      have: appearances.length,
      need: PLAYER_MIN_APPEARANCES,
      playerId: finite(playerId),
      playerName: resolvedName,
      team: teamName,
      sport: norm(sport),
      league: league || String(sport || '').toUpperCase(),
      provenance: { assembledAt: toIsoUtc(assembledAt), unreadableMatches: unread.length },
    };
  }

  const starts = appearances.filter((l) => l.part === 'started').length;
  const subApps = appearances.filter((l) => l.part === 'came_on').length;
  const bookings = appearances.filter((l) => l.booked).length;
  const dismissals = appearances.filter((l) => l.sentOff).length;
  const goals = appearances.reduce((s, l) => s + l.goals, 0);
  const missed = readable.filter((l) => l.part === 'absent' || l.part === 'unused').length;
  // The provider writes the reason as "..._suspension" (read 2026-12-30), which /suspend/ did not match.
  const suspended = readable.filter((l) => l.part === 'absent' && /suspen/i.test(String(l.absentReason || ''))).length;

  const sinceDate = readable[0].day;
  const throughDate = readable[readable.length - 1].day;
  const windowLabel = sinceDate === throughDate ? sinceDate : `${sinceDate} to ${throughDate}`;
  const oldestFetch = readable.map((l) => l.fetchedAt).sort()[0] || toIsoUtc(assembledAt);

  // Recent change detection: compare last 5 appearances vs. earlier ones (mirrors Change.fs + PlayerRun.fs)
  let minutesShift = { status: 'insufficient', have: Math.min(CHANGE_RECENT_WINDOW, Math.max(0, appearances.length - CHANGE_RECENT_WINDOW)), need: CHANGE_RECENT_WINDOW };
  let bookingShift = { status: 'insufficient', have: Math.min(CHANGE_RECENT_WINDOW, Math.max(0, appearances.length - CHANGE_RECENT_WINDOW)), need: CHANGE_RECENT_WINDOW };

  if (appearances.length >= CHANGE_RECENT_WINDOW * 2) {
    const earlier = appearances.slice(0, appearances.length - CHANGE_RECENT_WINDOW);
    const recent = appearances.slice(appearances.length - CHANGE_RECENT_WINDOW);

    const avgMinBefore = earlier.reduce((s, l) => s + l.minutes, 0) / earlier.length;
    const avgMinNow = recent.reduce((s, l) => s + l.minutes, 0) / recent.length;
    if (Math.abs(avgMinNow - avgMinBefore) >= MINUTES_MOVE_BAR) {
      minutesShift = {
        status: 'found',
        direction: avgMinNow > avgMinBefore ? 'up' : 'down',
        before: Math.round(avgMinBefore),
        now: Math.round(avgMinNow),
        statement: `${possessive(resolvedName)} minutes moved from ${Math.round(avgMinBefore)} to ${Math.round(avgMinNow)} over the last five outings`,
      };
    } else {
      minutesShift = { status: 'nothing_notable', before: Math.round(avgMinBefore), now: Math.round(avgMinNow) };
    }

    const bookBefore = earlier.filter((l) => l.booked).length / earlier.length;
    const bookNow = recent.filter((l) => l.booked).length / recent.length;
    if (Math.abs(bookNow - bookBefore) >= BOOKING_SHARE_MOVE_BAR) {
      bookingShift = {
        status: 'found',
        direction: bookNow > bookBefore ? 'up' : 'down',
        beforePct: Math.round(bookBefore * 100),
        nowPct: Math.round(bookNow * 100),
        statement: `${possessive(resolvedName)} booking rate shifted over the last five outings`,
      };
    } else {
      bookingShift = { status: 'nothing_notable', beforePct: Math.round(bookBefore * 100), nowPct: Math.round(bookNow * 100) };
    }
  }

  const limits = [`Counts matches with a confirmed team sheet and a full-time record (${readable.length} matches, ${windowLabel}).`];
  if (unread.length > 0) {
    limits.push(`${unread.length} archived match${unread.length === 1 ? '' : 'es'} could not be read and ${unread.length === 1 ? 'was' : 'were'} left out.`);
  }

  const receipt = {
    claimKind: 'measured',
    standing: 'Measured from confirmed archived lineups and match events.',
    method: { name: 'r2 archived player run', version: 1, needs: PLAYER_MIN_APPEARANCES },
    sample: appearances.length,
    window: windowLabel,
    facts: [
      {
        statement: `${resolvedName}: ${appearances.length} appearances (${starts} starts, ${subApps} off the bench), ${goals} goal${goals === 1 ? '' : 's'}, ${bookings} booked, ${dismissals} dismissal${dismissals === 1 ? '' : 's'}, did not play in ${missed} of ${readable.length} matches (${suspended} suspended) since ${sinceDate}`,
        sources: [sourceRef('bsd', 'R2 bsd/*/lineups.json + incidents.json', 'lineups,incidents', oldestFetch)],
      },
    ],
    alternatives: [],
    asOf: oldestFetch,
    limits,
  };

  // Each sentence says only what was counted, carries at most one numeral, and uses no word of FIELD's own (a writer copies what it is given).
  const month = MONTHS[Number(sinceDate.slice(5, 7)) - 1];
  // A name with a digit ("Ligue 1", "Iberia 1999") would put a second number in a sentence, so the sentence does without the name.
  const plain = (name, instead) => (/\d/.test(String(name)) ? instead : name);
  const competition = plain(league || String(sport || '').toUpperCase(), 'league');
  const club = plain(teamName, 'the club');
  const times = dismissals === 1 ? 'once' : dismissals === 2 ? 'twice' : `${dismissals} times`;
  const recorded = `recorded ${competition} appearances for ${club} since ${month}`;
  let leadText;
  if (dismissals >= 1) {
    leadText = `${resolvedName} has been sent off ${times} in ${recorded}.`;
  } else if (goals >= 4) {
    leadText = `${resolvedName} has scored ${goals} goals in ${recorded}.`;
  } else if (bookings * 2 >= appearances.length) {
    leadText = `${resolvedName} has been booked in at least half of their ${recorded}.`;
  } else if (starts > subApps) {
    leadText = `${resolvedName} has started most of their ${recorded}.`;
  } else if (subApps > starts) {
    leadText = `${resolvedName} has come off the bench in most of their ${recorded}.`;
  } else {
    leadText = `${resolvedName} has split their ${recorded} between starting and coming off the bench.`;
  }

  let secondText = null;
  if (minutesShift.status === 'found') {
    secondText = minutesShift.direction === 'up'
      ? 'Their minutes have risen over their last five appearances.'
      : 'Their minutes have fallen over their last five appearances.';
  } else if (bookingShift.status === 'found') {
    secondText = bookingShift.direction === 'up'
      ? 'Bookings have come more often in their last five appearances.'
      : 'Bookings have come less often in their last five appearances.';
  } else if (appearances.length >= CHANGE_RECENT_WINDOW * 2) {
    secondText = 'Neither their minutes nor their bookings have shifted much in their last five appearances.';
  }

  const clauses = [
    { id: 'p1', text: leadText, role: 'lead', receipt },
    ...(secondText ? [{ id: 'p2', text: secondText, role: 'evidence', receipt }] : []),
  ];

  return {
    schema: 'field.gio.player.v1',
    status: 'found',
    playerId: finite(playerId),
    playerName: resolvedName,
    team: teamName,
    sport: norm(sport),
    league: league || String(sport || '').toUpperCase(),
    window: { from: sinceDate, to: throughDate, label: windowLabel },
    counts: { matchesRead: readable.length, appearances: appearances.length, starts, subApps, goals, bookings, dismissals, missed, suspended },
    recentChange: { minutes: minutesShift, bookings: bookingShift },
    brief: {
      text: clauses.map((c) => c.text).join(' '),
      clauses,
    },
    provenance: { assembledAt: toIsoUtc(assembledAt), asOf: oldestFetch, unreadableMatches: unread.length },
  };
}

// ── 2. R2 Process vs. Scoreboard & R2 Discipline Fault-Line ──────────────────

/**
 * Compare soccer shot quality (xG) and shot share from R2 `stats.json` against the final score.
 * Returns `found` (`inferred`, with finishing/goalkeeping variance as an open alternative), `nothing_notable`,
 * `insufficient`, or `not_applicable`.
 */
export function analyzeSoccerProcessFromR2({ game, statsBody, fetchedAt, copyFinal }) {
  const hs = finite(game?.home_score ?? game?.homeScore);
  const as = finite(game?.away_score ?? game?.awayScore);
  if (hs === null || as === null) return { status: 'unavailable', reason: 'game has no final score' };
  if (!statsBody || !Array.isArray(statsBody.shotmap)) {
    return { status: 'not_applicable', why: 'no archived R2 shotmap for this match' };
  }

  // A stored copy is the capture from about the 90th minute until the hourly finalize pass (src/bsd-finalize.js) replaces it with the full-time one. On a
  // 30-match comparison 22 stored copies held fewer shots than BSD served (outbox/bsd-stored-copy-2026-12-26.md; Chelsea v Aston Villa: 25 stored, 28 served,
  // with different xG totals), so an inference from one is not made: the finding is unavailable until the copy is final.
  if (copyFinal !== true) {
    return { status: 'unavailable', reason: 'the stored copy is the in-play capture from about the 90th minute; the hourly finalize pass has not replaced it yet' };
  }

  // The shot's fields, read from 2,305 real shots of 80 finished matches (2026-12-27, outbox/gio-shot-side-orientation-probe-2026-12-27.out):
  // `home` is the side (a boolean on every shot) and `gtype` is the goal kind (`regular`, `penalty`, `own`; present on goals only).
  // What counts as a shot is defined in src/shot-figures.js: not an own goal (credited to the beneficiary's side, so not a chance that side
  // created) and not a shootout kick.
  const shots = statsBody.shotmap.filter(countsAsShot);
  if (shots.length < PROCESS_MIN_SHOTS) {
    return { status: 'insufficient', have: shots.length, need: PROCESS_MIN_SHOTS };
  }
  // A shot with no boolean side is not counted for either team. Counting it for the away side is how an earlier reading of the
  // wrong field name (`is_home`) put all 23 shots of a real match on one team.
  const unsided = shots.filter((s) => typeof s.home !== 'boolean').length;
  if (unsided > 0) {
    return { status: 'unavailable', reason: `${unsided} of ${shots.length} shots carry no side (home is not true or false)` };
  }

  let homeShots = 0, awayShots = 0, homeXg = 0, awayXg = 0;
  for (const s of shots) {
    const isHome = s.home === true;
    if (isHome) homeShots++; else awayShots++;
    const xg = finite(s.xg);
    if (xg !== null) {
      if (isHome) homeXg += xg; else awayXg += xg;
    }
  }

  if (hs === as) {
    return { status: 'nothing_notable', why: 'match finished level' };
  }

  const homeWon = hs > as;
  const winner = homeWon ? game.home : game.away;
  const loser = homeWon ? game.away : game.home;
  const winShots = homeWon ? homeShots : awayShots;
  const loseShots = homeWon ? awayShots : homeShots;
  const winXg = homeWon ? homeXg : awayXg;
  const loseXg = homeWon ? awayXg : homeXg;
  const xgGap = loseXg - winXg; // positive means loser created more xG than winner

  // xG is used only when every counted shot carries a number BSD measured. BSD estimates an own goal's xG (7 of 80 sampled matches had exactly one estimated
  // shot, and in all 7 it was an own goal: outbox/gio-process-trigger-rate-probe-2026-12-28.out), and an own goal is not counted here, so that does not make a
  // match unreliable. An estimated or missing xG on a counted shot does (18 of 1,786 stored matches, 2026-12-27, were estimated on every shot).
  const unreliableXg = shots.filter((s) => finite(s.xg) === null || s.xg_estimated === true).length;
  const hasReliableXg = unreliableXg === 0;
  // A shot count is worded only where src/shot-figures.js says it is worth stating: the side with more shots is not ahead, has at least twice the
  // other's and at least 10. That rule, not a bar of this file's, decides both whether shots are a trigger and whether a count appears in a fact.
  const countsStated = disagreesWithScore('soccer', { shots: winShots, score: homeWon ? hs : as }, { shots: loseShots, score: homeWon ? as : hs });
  // Two triggers, and the sentence says which one fired. On 63 real decided matches the old share bar (winner under 40% of the shots) fired 8 times
  // without the xG trigger, and in 3 of those the winner had the HIGHER xG (3.06 to 2.14 on 10 of 31 shots, Stoke 1-2 Wrexham). Shots alone fire only
  // when xG is not reliable or the side with more shots also had at least as much xG.
  const xgTrigger = hasReliableXg && xgGap >= PROCESS_XG_GAP_BAR;
  const shareTrigger = countsStated && (!hasReliableXg || xgGap >= 0);
  const againstRunOfPlay = xgTrigger || shareTrigger;

  if (!againstRunOfPlay) {
    return { status: 'nothing_notable', why: 'final result broadly aligned with archived shot balance' };
  }

  const asOf = toIsoUtc(fetchedAt || game.finalized_at);
  const shotSource = [sourceRef('bsd', 'R2 bsd/*/stats.json', 'shotmap', asOf)];
  const facts = [];
  if (hasReliableXg) {
    facts.push({
      statement: xgGap > 0
        ? `${loser} out-created ${winner} by ${loseXg.toFixed(2)} to ${winXg.toFixed(2)} xG${countsStated ? ` (${loseShots} shots to ${winShots})` : ''}`
        : `xG was level at ${loseXg.toFixed(2)} each${countsStated ? ` (${loseShots} shots to ${winShots})` : ''}`,
      sources: shotSource,
    });
  }
  if (shareTrigger) {
    facts.push({ statement: `${loser} took ${loseShots} of the match's ${shots.length} shots while ${winner} took ${winShots}`, sources: shotSource });
  }
  facts.push({ statement: `Final score: ${game.home} ${hs}, ${game.away} ${as}`, sources: [sourceRef('field_archive', 'D1 regular_season_games', 'home_score,away_score', asOf)] });

  return {
    status: 'found',
    claimKind: 'inferred',
    statement: xgTrigger
      ? `${winner} took the points even though ${loser} carried the better of the chances`
      : `${winner} took the points on the smaller share of the shots`,
    standing: 'Inferred from the record; 2 alternatives remain open.',
    method: { name: 'r2 shot quality against final score', version: 1, needs: PROCESS_MIN_SHOTS },
    sample: shots.length,
    window: String(game.date ?? '').slice(0, 10),
    facts,
    alternatives: [
      { explanation: 'single-match finishing or goalkeeping variance', status: 'untested', evidence: null },
      { explanation: 'game-state effects after taking an early lead', status: 'untested', evidence: null },
    ],
    asOf,
    limits: [
      `Measured across ${shots.length} shots in the archived R2 shotmap, own goals and shootout kicks left out.`,
      ...(unreliableXg > 0 ? [`xG is not used: ${unreliableXg} of those shots carry an xG that BSD marks as estimated or does not give.`] : []),
    ],
  };
}

/**
 * Scan a club's prior archived R2 `incidents.json` files (`>= 5` matches) for recurring slow starts
 * (conceding in the opening 15 minutes) or repeat disciplinary cards.
 */
export function computeR2FaultLines({ teamName, tonightIncidents, tonightIsHome, priorIncidentsList, assembledAt }) {
  const validPriors = (priorIncidentsList || []).filter((p) => p && hasFullTimeMarker(p.incidents));
  if (validPriors.length < DISCIPLINE_MIN_MATCHES) return [];

  const dates = validPriors.map((p) => String(p.day ?? '').slice(0, 10)).filter(Boolean).sort();
  const windowLabel = dates.length >= 2 ? `${dates[0]} to ${dates[dates.length - 1]}` : (dates[0] || 'archived run');
  const asOf = toIsoUtc(validPriors[0]?.fetchedAt || assembledAt);

  const concededEarly = (incBody, isHomeSide) => {
    const list = Array.isArray(incBody?.incidents) ? incBody.incidents : [];
    return list.some((e) => norm(e?.type) === 'goal' && finite(e?.minute) !== null && finite(e.minute) <= 15 && e?.is_home === !isHomeSide);
  };

  const threads = [];
  const earlyCount = validPriors.filter((p) => concededEarly(p.incidents, p.isHome)).length;
  if (earlyCount >= 3 && earlyCount / validPriors.length >= 0.45) {
    const tonightEarly = tonightIncidents && hasFullTimeMarker(tonightIncidents)
      ? concededEarly(tonightIncidents, tonightIsHome)
      : null;
    const verdict = tonightEarly === null ? 'open' : (tonightEarly ? 'confirmed' : 'broken');
    const summary =
      verdict === 'broken'
        ? `${teamName} finally got through the opening quarter-hour cleanly after a stretch of early concessions`
        : verdict === 'confirmed'
          ? `Another early concession hit ${teamName}, repeating a fault line from the archive`
          : `Early goals against have been a recurring fault line for ${teamName} across the archive`;
    threads.push({
      team: teamName,
      topic: 'Opening-quarter vulnerability',
      summary,
      verdict,
      sample: validPriors.length,
      window: windowLabel,
      asOf,
    });
  }

  return threads;
}

/** Pick up to 2 notable player IDs (dismissed first, then goalscorers) from tonight's BSD `incidents.json`. */
export function selectKeyActorIdsFromIncidents(incidentsBody, maxActors = 2) {
  const list = Array.isArray(incidentsBody?.incidents) ? incidentsBody.incidents : [];
  const picked = [];
  const seen = new Set();
  const add = (id, name, isHome, reason) => {
    const pid = finite(id);
    if (pid === null || seen.has(pid) || picked.length >= maxActors) return;
    seen.add(pid);
    picked.push({ playerId: pid, playerName: name ? String(name).trim() : null, isHome: Boolean(isHome), reason });
  };
  for (const e of list) {
    if (norm(e?.type) === 'card' && ['red', 'yellowred'].includes(norm(e?.card_type))) {
      add(e.player_id, e.player, e.is_home, 'dismissal');
    }
  }
  for (const e of list) {
    if (norm(e?.type) === 'goal' && norm(e?.goal_type) !== 'owngoal') {
      add(e.player_id, e.player, e.is_home, 'goal');
    }
  }
  return picked;
}

// ── 3. R2 fetch helpers & HTTP handler: GET /v2/gio/player ───────────────────

async function readR2Json(bucket, key) {
  if (!bucket || !key) return null;
  try {
    const obj = await bucket.get(key);
    if (!obj) return null;
    const text = await obj.text();
    // `final: 'true'` is what src/bsd-finalize.js writes when it replaces the in-play capture (about the 90th minute) with the full-time copy.
    return { body: JSON.parse(text), uploadedAt: obj.uploaded ? obj.uploaded.toISOString() : null, final: obj.customMetadata?.final === 'true' };
  } catch {
    return null;
  }
}

/**
 * Load one player's archived R2 BSD match lines for a team (bounded to the 24 most recent finalized rows with `bsd_event_id`).
 * `through` (YYYY-MM-DD) ends the run at that day, so a game's note never reads a later match; `cache` shares reads between two players.
 */
export async function loadPlayerRunFromArchive({ db, bucket, sport, league, teamName, playerId, playerName, assembledAt, through = null, cache = new Map() }) {
  const prefix = bsdR2PrefixForSport(sport);
  if (!prefix || !db || !bucket) {
    return {
      schema: 'field.gio.player.v1',
      status: 'not_applicable',
      reason: 'R2 player archive is available for BSD-covered soccer leagues only',
      playerId: finite(playerId),
      playerName: playerName || null,
      team: teamName,
      sport: norm(sport),
      league: league || String(sport || '').toUpperCase(),
      provenance: { assembledAt: toIsoUtc(assembledAt), unreadableMatches: 0 },
    };
  }

  const rowsRes = await db.prepare(
    `SELECT id, league, date, home, away, bsd_event_id, finalized_at
     FROM regular_season_games
     WHERE lower(sport) = ? AND bsd_event_id IS NOT NULL AND finalized_at IS NOT NULL
       AND (lower(home) = ? OR lower(away) = ?)${through ? ' AND date <= ?' : ''}
     ORDER BY date DESC
     LIMIT 24`
  )
    .bind(norm(sport), norm(teamName), norm(teamName), ...(through ? [through] : []))
    .all();

  const rows = Array.isArray(rowsRes?.results) ? rowsRes.results : [];
  const matchRecords = await Promise.all(
    rows.map(async (r) => {
      const base = `bsd/${prefix}/${r.bsd_event_id}`;
      const read = (key) => {
        if (!cache.has(key)) cache.set(key, readR2Json(bucket, key));
        return cache.get(key);
      };
      const [lin, inc] = await Promise.all([read(`${base}/lineups.json`), read(`${base}/incidents.json`)]);
      return {
        day: r.date,
        side: norm(r.home) === norm(teamName) ? 'home' : 'away',
        skip: inc && inc.final !== true ? 'its stored match events are not yet the full-time copy' : null,
        lineups: lin?.body ?? null,
        incidents: inc?.body ?? null,
        fetchedAt: inc?.uploadedAt || lin?.uploadedAt || r.finalized_at || assembledAt,
      };
    })
  );

  // The club and competition as the archive spells them, whatever casing the caller used.
  const named = rows[0] ? (norm(rows[0].home) === norm(teamName) ? rows[0].home : rows[0].away) : teamName;
  return analyzePlayerRun({ playerId, playerName, teamName: named, sport, league: league || rows[0]?.league, matchRecords, assembledAt });
}

/**
 * Optional R2 enrichment for `GET /v2/gio/journalism` when the game is a finalized soccer match with `bsd_event_id`
 * and `env.FIELD_DATA` is bound. Fails closed to empty enrichment without breaking D1-only responses.
 */
export async function loadSoccerR2Enrichment({ db, bucket, game, peers, assembledAt }) {
  const prefix = bsdR2PrefixForSport(game?.sport);
  const bsdId = game?.bsd_event_id ? String(game.bsd_event_id) : null;
  if (!prefix || !bsdId || !bucket) {
    return { process: { status: 'not_applicable', why: 'no R2 soccer archive for this game' }, actorMemory: [], r2Threads: [] };
  }

  const base = `bsd/${prefix}/${bsdId}`;
  const [statsObj, incObj] = await Promise.all([
    readR2Json(bucket, `${base}/stats.json`),
    readR2Json(bucket, `${base}/incidents.json`),
  ]);

  const process = analyzeSoccerProcessFromR2({
    game,
    statsBody: statsObj?.body ?? null,
    fetchedAt: statsObj?.uploadedAt || game.finalized_at || assembledAt,
    copyFinal: statsObj?.final === true,
  });

  // Actor memory: up to two players of this match (sent off first, then scorers), each counted from their club's matches up to and including this one.
  // It waits for this match's full-time copy, and a run that does not reach this match is not attached: a note that leaves tonight out could contradict it.
  const actorMemory = [];
  if (db && incObj?.final === true) {
    const gameDay = String(game.date ?? '').slice(0, 10);
    const actors = selectKeyActorIdsFromIncidents(incObj.body, 2);
    const cache = new Map();
    const runs = await Promise.all(actors.map((actor) => loadPlayerRunFromArchive({
      db,
      bucket,
      sport: game.sport,
      league: game.league,
      teamName: actor.isHome ? game.home : game.away,
      playerId: actor.playerId,
      playerName: actor.playerName,
      assembledAt,
      through: gameDay,
      cache,
    })));
    runs.forEach((run, i) => {
      if (run.status !== 'found' || run.window.to !== gameDay) return;
      actorMemory.push({
        playerId: run.playerId,
        playerName: run.playerName,
        team: run.team,
        trigger: actors[i].reason,
        window: run.window.label,
        text: run.brief.text,
        clauses: run.brief.clauses,
      });
    });
  }

  // R2 discipline / early-concession fault lines for home & away (up to 8 prior archived BSD matches each)
  const r2Threads = [];
  const gameDate = String(game.date ?? '').slice(0, 10);
  for (const [teamName, isHomeTonight] of [[game.home, true], [game.away, false]]) {
    const teamPriors = (peers || [])
      .filter((p) =>
        String(p.id) !== String(game.id)
        && String(p.date ?? '').slice(0, 10) < gameDate
        && p.bsd_event_id
        && (norm(p.home) === norm(teamName) || norm(p.away) === norm(teamName))
      )
      .slice(0, 8);
    if (teamPriors.length >= DISCIPLINE_MIN_MATCHES) {
      const priorInc = await Promise.all(
        teamPriors.map(async (p) => {
          const obj = await readR2Json(bucket, `bsd/${prefix}/${p.bsd_event_id}/incidents.json`);
          return obj?.body ? { day: p.date, isHome: norm(p.home) === norm(teamName), incidents: obj.body, fetchedAt: obj.uploadedAt || p.finalized_at } : null;
        })
      );
      r2Threads.push(
        ...computeR2FaultLines({
          teamName,
          tonightIncidents: incObj?.body ?? null,
          tonightIsHome: isHomeTonight,
          priorIncidentsList: priorInc.filter(Boolean),
          assembledAt,
        })
      );
    }
  }

  return { process, actorMemory, r2Threads };
}

/**
 * HTTP handler: `GET /v2/gio/player?sport=<sport>&team=<team>&playerId=<id>[&name=<name>]`
 */
export async function handleV2GioPlayerRoute({ url, env, corsHeaders = {} }) {
  const sport = url.searchParams.get('sport');
  const team = url.searchParams.get('team');
  const playerId = url.searchParams.get('playerId');
  const playerName = url.searchParams.get('name') || null;

  if (!sport || !team || !playerId || finite(playerId) === null) {
    return new Response(
      JSON.stringify({ ok: false, error: 'missing or invalid query params: sport, team, playerId' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
  if (!env?.ARCHIVE_DB || !env?.FIELD_DATA) {
    return new Response(
      JSON.stringify({ ok: false, error: 'archive or R2 data store unavailable' }),
      { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const assembledAt = new Date().toISOString();
    const payload = await loadPlayerRunFromArchive({
      db: env.ARCHIVE_DB,
      bucket: env.FIELD_DATA,
      sport,
      teamName: team,
      playerId: Number(playerId),
      playerName,
      assembledAt,
    });
    const status = payload.status === 'not_applicable' ? 404 : 200;
    return new Response(JSON.stringify(payload), {
      status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: 'archive player read failed', detail: String(err?.message || err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}
