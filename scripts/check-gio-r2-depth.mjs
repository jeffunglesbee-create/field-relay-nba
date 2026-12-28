#!/usr/bin/env node
/**
 * check-gio-r2-depth.mjs — Tests and mutation checks for Pass 2 GIO journalism:
 *   - src/gio-r2-depth.js (R2 BSD player run, GET /v2/gio/player, R2 process vs. scoreboard, R2 fault lines)
 *   - Pass 2 team-level (non-rematch) prior brief callbacks & ADR-002-safe formatEditorialPromptPacket
 *   - src/context-assembler.js buildGioArchiveEditorialContext (finalized-only, zero drama_peak leakage)
 *
 * Usage:
 *   node scripts/check-gio-r2-depth.mjs
 *   node scripts/check-gio-r2-depth.mjs --mutate
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const HERE = fileURLToPath(import.meta.url);
const R2_SRC = fileURLToPath(new URL('../src/gio-r2-depth.js', import.meta.url));
const R2_MOD_PATH = process.env.GIO_R2_MODULE || R2_SRC;

const r2Mod = await import(pathToFileURL(R2_MOD_PATH).href);
const {
  bsdR2PrefixForSport,
  parsePlayerMatchLine,
  analyzePlayerRun,
  analyzeSoccerProcessFromR2,
  computeR2FaultLines,
  selectKeyActorIdsFromIncidents,
  handleV2GioPlayerRoute,
} = r2Mod;

const journMod = await import(pathToFileURL(fileURLToPath(new URL('../src/gio-journalism.js', import.meta.url))).href);
const {
  computeTeamBriefCallbacks,
  assembleGioJournalism,
  formatEditorialPromptPacket,
} = journMod;

const caMod = await import(pathToFileURL(fileURLToPath(new URL('../src/context-assembler.js', import.meta.url))).href);
const { buildGioArchiveEditorialContext } = caMod;

const ASSEMBLED = '2026-12-27T06:00:00Z';

function mkLineups(playerId, status = 'confirmed', asStarter = true, unavailableReason = null) {
  const player = { id: playerId, name: 'J. Gomes', short_name: 'J. Gomes' };
  return {
    lineup_status: status,
    home: {
      players: asStarter ? [player] : [],
      substitutes: !asStarter && !unavailableReason ? [player] : [],
    },
    away: { players: [], substitutes: [] },
    unavailable_players: {
      home: unavailableReason ? [{ id: playerId, name: 'J. Gomes', reason: unavailableReason }] : [],
      away: [],
    },
  };
}

function mkIncidents({ ft = true, events = [] } = {}) {
  return {
    incidents: [
      ...events,
      ...(ft ? [{ type: 'period', minute: 90, text: 'FT', is_live: false }] : []),
    ],
  };
}

const rows = [];
function check(id, desc, fn) {
  try {
    fn();
    rows.push({ id, desc, ok: true });
  } catch (err) {
    rows.push({ id, desc, ok: false, error: err?.message || String(err) });
  }
}

check('P1', 'bsdR2PrefixForSport maps supported BSD soccer keys and refuses NBA', () => {
  assert.equal(bsdR2PrefixForSport('epl'), 'epl');
  assert.equal(bsdR2PrefixForSport('eng.1'), 'epl');
  assert.equal(bsdR2PrefixForSport('wc26'), 'wc26');
  assert.equal(bsdR2PrefixForSport('nba'), null);
});

check('P1b', 'every competition label the archive stores resolves to the prefix that holds its matches (measured, outbox/gio-r2-prefix-by-label-probe-2026-12-27.out)', () => {
  // The archive's `sport` column is a display label. 14 labels carry a BSD id (D1, 2026-12-27); the second column is the prefix the probe found their matches under.
  const measured = {
    'Bundesliga': 'bundesliga', 'EFL Championship': 'eflchamp', 'EFL Cup': 'eflcup', 'EPL': 'epl', 'La Liga': 'laliga', 'Ligue 1': 'ligue1', 'MLS': 'mls', 'Serie A': 'seriea',
    'UEFA Champions League': 'ucl', 'UEFA Champions League Qualifying': 'ucl', 'UEFA Europa Conference League': 'conference',
    'UEFA Europa League': 'europa', 'UEFA Europa League Qualifying': 'europa',
    // 0 of its 6 newest matches are in the bucket under any prefix, so it is not mapped to a guess.
    'UEFA Europa Conference League Qualifying': null,
  };
  assert.equal(Object.keys(measured).length, 14);
  for (const [label, prefix] of Object.entries(measured)) assert.equal(bsdR2PrefixForSport(label), prefix, label);
});

// One finished match exactly as served on 2026-12-27: Coventry 1-3 Chelsea, BSD 209696: R2 stats.json + incidents.json, and BSD's lineups document.
const REAL_MATCH = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-bsd-epl-209696-2026-12-27.json', import.meta.url)), 'utf8'));

check('P2b', 'parsePlayerMatchLine on a REAL lineups document and its real incidents conserves players, substitutions, goals and minutes', () => {
  const { lineups, incidents } = REAL_MATCH;
  const sheet = ['home', 'away'].flatMap((s) => [...lineups.lineups[s].players, ...lineups.lineups[s].substitutes]);
  assert.equal(sheet.length, 40);
  const lines = sheet.map((p) => parsePlayerMatchLine({ day: '2026-12-27', playerId: p.id, lineups, incidents, fetchedAt: ASSEMBLED }));
  assert.ok(lines.every((r) => r.ok), 'every one of the 40 listed players parses');
  const parts = {};
  for (const { line } of lines) parts[line.part] = (parts[line.part] || 0) + 1;
  assert.deepEqual(parts, { started: 22, came_on: 9, unused: 9 });
  assert.equal(incidents.incidents.filter((e) => e.type === 'substitution').length, 9, 'as many substitutions as came-on players');
  assert.equal(lines.reduce((a, { line }) => a + line.goals, 0), incidents.incidents.filter((e) => e.type === 'goal' && String(e.goal_type).toLowerCase() !== 'owngoal').length);
  assert.equal(lines.reduce((a, { line }) => a + line.minutes, 0), 1980, 'minutes sum to 22 x 90 when no one is sent off');
});

check('P2', 'parsePlayerMatchLine refuses unconfirmed sheets and records without full time', () => {
  const unconf = parsePlayerMatchLine({
    day: '2026-12-01',
    playerId: 528,
    lineups: mkLineups(528, 'predicted', true),
    incidents: mkIncidents({ ft: true }),
    fetchedAt: ASSEMBLED,
  });
  assert.equal(unconf.ok, false);
  assert.match(unconf.reason, /not confirmed/);

  const noFt = parsePlayerMatchLine({
    day: '2026-12-01',
    playerId: 528,
    lineups: mkLineups(528, 'confirmed', true),
    incidents: mkIncidents({ ft: false }),
    fetchedAt: ASSEMBLED,
  });
  assert.equal(noFt.ok, false);
  assert.match(noFt.reason, /full time/);
});

check('P3', 'parsePlayerMatchLine excludes own goals and caps minutes on red card', () => {
  const res = parsePlayerMatchLine({
    day: '2026-12-21',
    playerId: 528,
    lineups: mkLineups(528, 'confirmed', true),
    incidents: mkIncidents({
      ft: true,
      events: [
        { type: 'goal', minute: 20, player_id: 528, goal_type: 'owngoal' },
        { type: 'card', minute: 55, player_id: 528, card_type: 'yellowred' },
      ],
    }),
    fetchedAt: ASSEMBLED,
  });
  assert.equal(res.ok, true);
  assert.equal(res.line.goals, 0);
  assert.equal(res.line.sentOff, true);
  assert.equal(res.line.minutes, 55);
});

check('P4', 'analyzePlayerRun refuses fewer than 5 appearances and produces nimble click-for-claim brief from 10+ appearances', () => {
  const shortRecs = Array.from({ length: 3 }, (_, i) => ({
    day: `2026-10-0${i + 1}`,
    lineups: mkLineups(528, 'confirmed', true),
    incidents: mkIncidents({ ft: true }),
    fetchedAt: ASSEMBLED,
  }));
  const ins = analyzePlayerRun({ playerId: 528, playerName: 'J. Gomes', teamName: 'Aston Villa', sport: 'epl', league: 'EPL', matchRecords: shortRecs, assembledAt: ASSEMBLED });
  assert.equal(ins.status, 'insufficient');
  assert.equal(ins.have, 3);
  assert.equal(ins.need, 5);

  const fullRecs = [
    ...Array.from({ length: 10 }, (_, i) => ({
      day: `2026-10-${String(i + 1).padStart(2, '0')}`,
      lineups: mkLineups(528, 'confirmed', true),
      incidents: mkIncidents({
        ft: true,
        events: i === 2 || i === 7
          ? [{ type: 'card', minute: 60, player_id: 528, card_type: 'red' }]
          : (i < 5 ? [] : [{ type: 'substitution', minute: 50, player_out_id: 528 }]),
      }),
      fetchedAt: ASSEMBLED,
    })),
    {
      day: '2026-11-01',
      lineups: mkLineups(528, 'confirmed', false, 'Suspended'),
      incidents: mkIncidents({ ft: true }),
      fetchedAt: ASSEMBLED,
    },
    // Unreadable match must be named in limits, not counted as missed
    {
      day: '2026-11-05',
      lineups: mkLineups(528, 'predicted', true),
      incidents: mkIncidents({ ft: true }),
      fetchedAt: ASSEMBLED,
    },
  ];
  const found = analyzePlayerRun({ playerId: 528, playerName: 'J. Gomes', teamName: 'Aston Villa', sport: 'epl', league: 'EPL', matchRecords: fullRecs, assembledAt: ASSEMBLED });
  assert.equal(found.schema, 'field.gio.player.v1');
  assert.equal(found.status, 'found');
  assert.equal(found.counts.appearances, 10);
  assert.equal(found.counts.dismissals, 2);
  assert.equal(found.counts.suspended, 1);
  assert.equal(found.recentChange.minutes.status, 'found');
  assert.equal(found.recentChange.minutes.direction, 'down');
  assert.equal(found.brief.clauses.length, 2);
  assert.ok(found.brief.clauses[0].receipt.limits.some((l) => l.includes('1 archived match could not be read')));
});

check('P5', 'analyzeSoccerProcessFromR2 flags win against xG/shot balance as inferred with open alternatives', () => {
  const game = { id: 'epl_1', date: '2026-12-21', home: 'Chelsea', away: 'Aston Villa', home_score: 0, away_score: 2, finalized_at: '2026-12-21 17:00:00' };
  // The shot's real keys (2,305 shots of 80 finished matches, 2026-12-27): `home` (boolean), `xg`, `type`, and `gtype` on goals only.
  const shotmap = [
    ...Array.from({ length: 10 }, () => ({ home: true, xg: 0.22, type: 'miss' })),
    ...Array.from({ length: 4 }, () => ({ home: false, xg: 0.15, type: 'miss' })),
  ];
  const proc = analyzeSoccerProcessFromR2({ game, statsBody: { shotmap }, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(proc.status, 'found');
  assert.equal(proc.claimKind, 'inferred');
  assert.ok(proc.alternatives.length >= 1);
  assert.match(proc.statement, /Aston Villa took the points even though Chelsea/);

  const tooFew = analyzeSoccerProcessFromR2({ game, statsBody: { shotmap: shotmap.slice(0, 6) }, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(tooFew.status, 'insufficient');
});

// The real captures: three finished matches' stats.json exactly as the bucket serves them, scores from the archive row.
const PROCESS_CASES = JSON.parse(readFileSync(fileURLToPath(new URL('../outbox/fixture-bsd-process-cases-2026-12-27.json', import.meta.url)), 'utf8')).cases;
const gameOf = (c, over = {}) => ({ id: c.d1_id, date: c.date, home: c.home, away: c.away, home_score: c.home_score, away_score: c.away_score, finalized_at: `${c.date} 20:00:00`, ...over });

check('P5a', 'the process finding puts each real shot on the side its `home` flag names (real stats.json, exact figures)', () => {
  // Schalke 2-1 Gladbach: Gladbach 22 shots / 2.25 xG, Schalke 12 / 1.28 (summed from the capture by an independent script).
  const c = PROCESS_CASES.xg_gap;
  const p = analyzeSoccerProcessFromR2({ game: gameOf(c), statsBody: c.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(p.status, 'found');
  // 22 shots to 12 is under twice the other side's, so src/shot-figures.js does not call it worth stating and the fact carries no shot count.
  assert.equal(p.facts[0].statement, 'Gladbach out-created Schalke by 2.25 to 1.28 xG');
  assert.ok(p.facts.every((f) => !/shots/.test(f.statement)), 'no fact states a shot count the shot module would not state');
  // The same capture with the score reversed (Gladbach win): their 2.25 xG and 22 shots are the winner's, so nothing is against the run of play.
  const reversed = analyzeSoccerProcessFromR2({ game: gameOf(c, { home_score: 1, away_score: 2 }), statsBody: c.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(reversed.status, 'nothing_notable');
  // A real match the result agrees with.
  const a = PROCESS_CASES.aligned;
  assert.equal(analyzeSoccerProcessFromR2({ game: gameOf(a), statsBody: a.stats, fetchedAt: ASSEMBLED, copyFinal: true }).status, 'nothing_notable');
});

check('P5d', 'shots alone never claim "the better of the chances": a winner with more xG is no finding, and the xG line keeps its direction when shots do fire', () => {
  // Stoke 1-2 Wrexham, a real capture: Wrexham took 10 of 31 shots and still created MORE xG, 3.06 to 2.14. Stoke's 21 shots are over twice Wrexham's and
  // Stoke were not ahead, so the shot module would state the count; the finding still does not fire, because the side with more shots did not have more xG.
  const c = PROCESS_CASES.share_only_winner_ahead_on_xg;
  const p = analyzeSoccerProcessFromR2({ game: gameOf(c), statsBody: c.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(p.status, 'nothing_notable');
  // The xG trigger keeps the stronger sentence, and its fact is still the first one.
  const g = PROCESS_CASES.xg_gap;
  const q = analyzeSoccerProcessFromR2({ game: gameOf(g), statsBody: g.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(q.statement, 'Schalke took the points even though Gladbach carried the better of the chances');
  // Shots fire alone when the side with more shots also had more xG: Lyon 1-2 Marseille, 27 shots to 6 on 1.39 xG to 0.96 (real capture).
  const l = PROCESS_CASES.shots_only_loser_ahead_on_xg;
  const r = analyzeSoccerProcessFromR2({ game: gameOf(l), statsBody: l.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(r.status, 'found');
  assert.equal(r.statement, 'Marseille took the points on the smaller share of the shots');
  assert.deepEqual(r.facts.map((f) => f.statement).slice(0, 2), [
    'Lyon out-created Marseille by 1.39 to 0.96 xG (27 shots to 6)',
    "Lyon took 27 of the match's 33 shots while Marseille took 6",
  ]);
  // Chelsea 0-2 Aston Villa, 19 shots to 9 on 1.44 xG to 1.42: the xG gap is far under the bar, the shot count carries the finding.
  const h = PROCESS_CASES.shots_only_xg_level;
  const s2 = analyzeSoccerProcessFromR2({ game: gameOf(h), statsBody: h.stats, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(s2.status, 'found');
  assert.match(s2.statement, /took the points on the smaller share of the shots$/);
});

check('P5g', 'xG that BSD marks as estimated on a counted shot is not used: the xG line goes, the limit says so, and shots fire only where the module would state them', () => {
  const g = PROCESS_CASES.xg_gap;   // 22 shots to 12: not worth stating, so with xG unusable nothing fires
  const est = { shotmap: g.stats.shotmap.map((s, i) => (i < 2 ? { ...s, xg_estimated: true } : s)) };
  const a = analyzeSoccerProcessFromR2({ game: gameOf(g), statsBody: est, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(a.status, 'nothing_notable');
  // The same Lyon capture with every xG marked estimated: shots alone fire (27 to 6), no fact quotes an xG, and the limit says xG is not used.
  const l = PROCESS_CASES.shots_only_loser_ahead_on_xg;
  const allEst = { shotmap: l.stats.shotmap.map((s) => ({ ...s, xg_estimated: true })) };
  const b = analyzeSoccerProcessFromR2({ game: gameOf(l), statsBody: allEst, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(b.status, 'found');
  assert.ok(b.facts.every((f) => !/xG/.test(f.statement)), 'no fact quotes an estimated xG');
  assert.match(b.limits[1], /^xG is not used: \d+ of those shots carry an xG that BSD marks as estimated or does not give\.$/);
  // Estimated xG on an OWN GOAL (7 of 80 real matches) does not make a match unreliable: own goals are not counted shots.
  const own = { shotmap: [...g.stats.shotmap, { home: true, xg: 0.4, xg_estimated: true, type: 'goal', gtype: 'own' }] };
  const c = analyzeSoccerProcessFromR2({ game: gameOf(g), statsBody: own, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(c.statement, 'Schalke took the points even though Gladbach carried the better of the chances');
  assert.ok(c.limits.every((l2) => !/xG is not used/.test(l2)));
  // A missing xG on a counted shot is the same: the match is not read on xG.
  const missing = { shotmap: l.stats.shotmap.map((s, i) => (i === 0 ? { ...s, xg: null } : s)) };
  const d = analyzeSoccerProcessFromR2({ game: gameOf(l), statsBody: missing, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.ok(d.facts.every((f) => !/xG/.test(f.statement)));
});

check('P5h', 'a shot count is worded only where the shot module says it is worth stating (twice the other side, at least 10, not ahead)', () => {
  const game = { id: 'x', date: '2026-12-27', home: 'A', away: 'B', home_score: 0, away_score: 1, finalized_at: '2026-12-27 20:00:00' };
  const mk = (homeShots, awayShots, homeXg, awayXg) => ({ shotmap: [
    ...Array.from({ length: homeShots }, () => ({ home: true, xg: homeXg, type: 'miss' })),
    ...Array.from({ length: awayShots }, () => ({ home: false, xg: awayXg, type: 'miss' })),
  ] });
  // 20 shots to 10: exactly twice, home not ahead (0-1): counted. xG 0.1 each: 2.0 to 1.0 in the loser's favour, a gap over the bar.
  const twice = analyzeSoccerProcessFromR2({ game, statsBody: mk(20, 10, 0.1, 0.1), fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(twice.status, 'found');
  assert.match(twice.facts[0].statement, /\(20 shots to 10\)$/);
  // 19 shots to 10 is under twice: the xG gap (1.9 to 1.0) still fires, and no fact says a shot count.
  const under = analyzeSoccerProcessFromR2({ game, statsBody: mk(19, 10, 0.1, 0.1), fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(under.status, 'found');
  assert.ok(under.facts.every((f) => !/shots/.test(f.statement)));
  // 18 shots to 8 on 0.05 xG each: twice and over 10, but the xG gap (0.9 to 0.4) is under the bar and the loser's xG is at least the winner's, so shots fire.
  const small = analyzeSoccerProcessFromR2({ game, statsBody: mk(18, 8, 0.05, 0.05), fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(small.status, 'found');
  assert.equal(small.statement, 'B took the points on the smaller share of the shots');
  // xG exactly level (12 x 0.25 = 6 x 0.5, both exact in binary) with 12 shots to 6: shots fire, and the xG line says level, never "out-created".
  const level = analyzeSoccerProcessFromR2({ game, statsBody: mk(12, 6, 0.25, 0.5), fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(level.status, 'found');
  assert.equal(level.facts[0].statement, 'xG was level at 3.00 each (12 shots to 6)');
  // 9 shots to 1 is under the floor of 10 shots for the side with more: no count is worded, so shots do not fire (the xG gap, 0.9 to 0.4, is under the bar).
  const floor = analyzeSoccerProcessFromR2({ game, statsBody: mk(9, 1, 0.1, 0.4), fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(floor.status, 'nothing_notable');
});

check('P5e', 'a stored copy the finalize pass has not replaced is never turned into a finding', () => {
  const c = PROCESS_CASES.xg_gap;
  for (const copyFinal of [false, undefined, 'true']) {
    const p = analyzeSoccerProcessFromR2({ game: gameOf(c), statsBody: c.stats, fetchedAt: ASSEMBLED, copyFinal });
    assert.equal(p.status, 'unavailable', String(copyFinal));
    assert.match(p.reason, /in-play capture from about the 90th minute/);
  }
});

check('P5b', 'a shot with no boolean side is named, never counted for the away team', () => {
  const c = PROCESS_CASES.xg_gap;
  const noSide = { shotmap: c.stats.shotmap.map((s, i) => (i === 0 ? { ...s, home: undefined } : s)) };
  const p = analyzeSoccerProcessFromR2({ game: gameOf(c), statsBody: noSide, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(p.status, 'unavailable');
  assert.match(p.reason, /1 of 34 shots carry no side/);
  // The old field name does not make a side: a shotmap carrying only `is_home` is refused, not read as all-away.
  const oldName = { shotmap: c.stats.shotmap.map(({ home, ...rest }) => ({ ...rest, is_home: home })) };
  assert.equal(analyzeSoccerProcessFromR2({ game: gameOf(c), statsBody: oldName, fetchedAt: ASSEMBLED, copyFinal: true }).status, 'unavailable');
});

check('P5c', 'own goals (gtype "own") and shootout kicks are left out of the shot volume', () => {
  const shots = [
    ...Array.from({ length: 9 }, () => ({ home: true, xg: 0.1, type: 'miss' })),
    ...Array.from({ length: 3 }, () => ({ home: false, xg: 0.9, type: 'goal', gtype: 'own' })),
    ...Array.from({ length: 4 }, () => ({ home: false, xg: 0.76, type: 'goal', gtype: 'penalty', sit: 'shootout' })),
  ];
  const p = analyzeSoccerProcessFromR2({ game: { id: 'x', date: '2026-12-27', home: 'A', away: 'B', home_score: 0, away_score: 1 }, statsBody: { shotmap: shots }, fetchedAt: ASSEMBLED, copyFinal: true });
  assert.equal(p.status, 'insufficient');
  assert.equal(p.have, 9);
});

check('P6', 'computeR2FaultLines flags recurring early concessions and tests tonight against the pattern', () => {
  const earlyGoalAway = mkIncidents({ ft: true, events: [{ type: 'goal', minute: 10, is_home: false }] });
  const cleanGame = mkIncidents({ ft: true, events: [{ type: 'goal', minute: 70, is_home: true }] });
  const priors = [
    { day: '2026-10-01', isHome: true, incidents: earlyGoalAway, fetchedAt: ASSEMBLED },
    { day: '2026-10-08', isHome: true, incidents: earlyGoalAway, fetchedAt: ASSEMBLED },
    { day: '2026-10-15', isHome: true, incidents: earlyGoalAway, fetchedAt: ASSEMBLED },
    { day: '2026-10-22', isHome: true, incidents: cleanGame, fetchedAt: ASSEMBLED },
    { day: '2026-10-29', isHome: true, incidents: cleanGame, fetchedAt: ASSEMBLED },
  ];
  const threads = computeR2FaultLines({
    teamName: 'Chelsea',
    tonightIncidents: cleanGame,
    tonightIsHome: true,
    priorIncidentsList: priors,
    assembledAt: ASSEMBLED,
  });
  assert.equal(threads.length, 1);
  assert.equal(threads[0].topic, 'Opening-quarter vulnerability');
  assert.equal(threads[0].verdict, 'broken');
});

check('P7', 'selectKeyActorIdsFromIncidents prioritizes dismissals then non-own-goal scorers', () => {
  const inc = mkIncidents({
    ft: true,
    events: [
      { type: 'goal', minute: 12, player_id: 10, player: 'O. Watkins', is_home: false, goal_type: 'regular' },
      { type: 'goal', minute: 30, player_id: 99, player: 'Own', is_home: false, goal_type: 'ownGoal' },
      { type: 'card', minute: 58, player_id: 528, player: 'J. Gomes', is_home: false, card_type: 'yellowred' },
    ],
  });
  const actors = selectKeyActorIdsFromIncidents(inc, 2);
  assert.equal(actors.length, 2);
  assert.equal(actors[0].playerId, 528);
  assert.equal(actors[0].reason, 'dismissal');
  assert.equal(actors[1].playerId, 10);
  // The real incident names a player by `player` (not `player_name`), and an own goal is spelled `ownGoal` there.
  assert.equal(actors[0].playerName, 'J. Gomes');
  assert.equal(actors[1].playerName, 'O. Watkins');
  const real = REAL_MATCH.incidents;
  const realActors = selectKeyActorIdsFromIncidents(real, 2);
  const firstGoal = real.incidents.find((e) => e.type === 'goal');
  assert.equal(realActors[0].playerId, firstGoal.player_id);
  assert.equal(realActors[0].playerName, firstGoal.player);
});

check('P8', 'computeTeamBriefCallbacks pulls non-rematch prior team briefs dated by that game and skips live briefs', () => {
  const game = { id: 'nba_t', sport: 'nba', league: 'NBA', date: '2026-12-26', home: 'Boston Celtics', away: 'Brooklyn Nets', home_score: 115, away_score: 105, finalized_at: '2026-12-26 23:00:00' };
  const peers = [
    { id: 'nba_bos_prev', espn_event_id: '501', sport: 'nba', league: 'NBA', date: '2026-12-22', home: 'Boston Celtics', away: 'Miami Heat', home_score: 110, away_score: 102, finalized_at: '2026-12-22 23:00:00' },
  ];
  const briefs = [
    { game_id: '501', date: '2026-12-23', brief_type: 'game_live', brief_text: 'Live halftime lead.', created_at: '2026-12-22 22:00:00' },
    { game_id: '501', date: '2026-12-23', brief_type: 'game_recap', brief_text: 'Boston leaned on Jayson Tatum down the stretch. Miami shot poorly.', created_at: '2026-12-23 01:00:00' },
  ];
  const cbs = computeTeamBriefCallbacks(game, peers, briefs, ASSEMBLED);
  assert.equal(cbs.length, 1);
  assert.equal(cbs[0].team, 'Boston Celtics');
  assert.equal(cbs[0].date, '2026-12-22');
  assert.equal(cbs[0].opponent, 'Miami Heat');
  assert.equal(cbs[0].excerpt, 'Boston leaned on Jayson Tatum down the stretch.');

  const doc = assembleGioJournalism({ game, peers, priorBriefs: briefs, assembledAt: ASSEMBLED });
  assert.equal(doc.teamCallbacks.length, 1);
  assert.ok(doc.brief.clauses.some((c) => c.role === 'callback' && c.text.includes('Miami Heat')));
});

check('P9', 'formatEditorialPromptPacket enforces ADR-002 PROHIBITED #3 by stripping drama-peak clauses', () => {
  const peers = Array.from({ length: 12 }, (_, idx) => ({
    id: `nba_${idx}`,
    sport: 'nba',
    league: 'NBA',
    date: `2026-11-${String(idx + 1).padStart(2, '0')}`,
    home: 'Boston Celtics',
    away: 'Miami Heat',
    home_score: 110,
    away_score: 102,
    drama_peak: 25 + idx * 2,
    finalized_at: `2026-11-${String(idx + 1).padStart(2, '0')} 23:00:00`,
  }));
  const game = {
    id: 'nba_drama_only',
    sport: 'nba',
    league: 'NBA',
    date: '2026-12-26',
    home: 'Orlando Magic',
    away: 'Atlanta Hawks',
    home_score: 105,
    away_score: 103,
    drama_peak: 95,
    finalized_at: '2026-12-26 23:00:00',
  };
  const doc = assembleGioJournalism({ game, peers, priorBriefs: [], assembledAt: ASSEMBLED });
  assert.equal(doc.analyses.outlier.status, 'found');
  const packet = formatEditorialPromptPacket(doc);
  assert.ok(packet.includes('Story shape:'));
  assert.ok(!/drama\s+peak/i.test(packet));
  assert.ok(!/cleared \d+ percent of stored games/i.test(packet), 'drama percentile clause must not enter LLM prompt');
});

const asyncFailures = [];
async function runAsync() {
  try {
    // P10: GET /v2/gio/player guards & 200 response
    const r400 = await handleV2GioPlayerRoute({ url: new URL('https://relay.test/v2/gio/player?sport=epl&team=Aston+Villa'), env: {} });
    assert.equal(r400.status, 400);
    const r503 = await handleV2GioPlayerRoute({ url: new URL('https://relay.test/v2/gio/player?sport=epl&team=Aston+Villa&playerId=528'), env: {} });
    assert.equal(r503.status, 503);

    const fakeRows = Array.from({ length: 6 }, (_, i) => ({
      id: `epl_${i}`,
      date: `2026-10-0${i + 1}`,
      home: 'Aston Villa',
      away: 'Chelsea',
      bsd_event_id: String(1000 + i),
      finalized_at: `2026-10-0${i + 1} 17:00:00`,
    }));
    const fakeDb = {
      prepare() {
        return {
          bind() {
            return {
              async all() { return { results: fakeRows }; },
            };
          },
        };
      },
    };
    const fakeBucket = {
      async get(key) {
        const body = key.endsWith('/lineups.json')
          ? mkLineups(528, 'confirmed', true)
          : mkIncidents({ ft: true, events: [{ type: 'card', minute: 40, player_id: 528, card_type: 'yellow' }] });
        return {
          uploaded: new Date(ASSEMBLED),
          async text() { return JSON.stringify(body); },
        };
      },
    };
    const r200 = await handleV2GioPlayerRoute({
      url: new URL('https://relay.test/v2/gio/player?sport=epl&team=Aston+Villa&playerId=528&name=J.+Gomes'),
      env: { ARCHIVE_DB: fakeDb, FIELD_DATA: fakeBucket },
    });
    assert.equal(r200.status, 200);
    const body = await r200.json();
    assert.equal(body.schema, 'field.gio.player.v1');
    assert.equal(body.status, 'found');
    assert.equal(body.counts.appearances, 6);

    // P11: context-assembler buildGioArchiveEditorialContext skips live games and returns packet for final games
    const liveBlock = await buildGioArchiveEditorialContext({ ARCHIVE_DB: fakeDb }, { sport: 'nba', date: '2026-12-26', id: '1', state: 'live' });
    assert.equal(liveBlock, '');

    const finalGame = { id: 'nba_f', espn_event_id: '999', sport: 'nba', league: 'NBA', date: '2026-12-26', home: 'Boston Celtics', away: 'Brooklyn Nets', home_score: 115, away_score: 105, finalized_at: '2026-12-26 23:00:00' };
    const finalDb = {
      prepare(sql) {
        return {
          bind() {
            return {
              async first() { return sql.includes('WHERE (espn_event_id = ? OR id = ?)') ? finalGame : null; },
              async all() { return { results: [] }; },
            };
          },
        };
      },
    };
    const finalBlock = await buildGioArchiveEditorialContext(
      { ARCHIVE_DB: finalDb },
      { sport: 'nba', date: '2026-12-26', espnEventId: '999', state: 'final' }
    );
    assert.ok(finalBlock.includes('[GIO ARCHIVE EDITORIAL BRIEF'));

    // P12: the enrichment end to end on a real capture: R2 is reached by the archive's competition LABEL, a copy without the finalize marker is refused,
    // and actor memory is the staged empty array.
    const { loadSoccerR2Enrichment } = r2Mod;
    const xgCase = PROCESS_CASES.xg_gap;
    const bucketOf = (final) => ({
      async get(key) {
        if (key !== 'bsd/bundesliga/213790/stats.json') return null;
        return { uploaded: new Date(ASSEMBLED), customMetadata: final ? { final: 'true', type: 'stats' } : { type: 'stats' }, async text() { return JSON.stringify(xgCase.stats); } };
      },
    });
    const bundesligaGame = { ...gameOf(xgCase), sport: 'Bundesliga', league: 'Bundesliga', bsd_event_id: '213790' };
    const enrFinal = await loadSoccerR2Enrichment({ db: null, bucket: bucketOf(true), game: bundesligaGame, peers: [], assembledAt: ASSEMBLED });
    assert.equal(enrFinal.process.status, 'found');
    assert.equal(enrFinal.process.facts[0].statement, 'Gladbach out-created Schalke by 2.25 to 1.28 xG');
    assert.deepEqual(enrFinal.actorMemory, []);
    const enrOpen = await loadSoccerR2Enrichment({ db: null, bucket: bucketOf(false), game: bundesligaGame, peers: [], assembledAt: ASSEMBLED });
    assert.equal(enrOpen.process.status, 'unavailable');
    const enrNoLeague = await loadSoccerR2Enrichment({ db: null, bucket: bucketOf(true), game: { ...bundesligaGame, sport: 'UEFA Europa Conference League Qualifying' }, peers: [], assembledAt: ASSEMBLED });
    assert.equal(enrNoLeague.process.status, 'not_applicable');
  } catch (err) {
    asyncFailures.push(err?.message || String(err));
  }
}
await runAsync();

const failed = rows.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.id}: ${r.desc} — ${r.error}`);
for (const e of asyncFailures) console.error('ASYNC FAIL:', e);
if (failed.length || asyncFailures.length) process.exit(1);

if (!process.argv.includes('--mutate')) {
  console.log(`check-gio-r2-depth: ${rows.length} sync + 3 async passed`);
  process.exit(0);
}

// ── Mutation checks (Rule 90) ────────────────────────────────────────────────
const MUTATIONS = [
  ['M1 player min appearances lowered to 1', 'const PLAYER_MIN_APPEARANCES = 5;', 'const PLAYER_MIN_APPEARANCES = 1;'],
  ['M2 unconfirmed lineup sheet accepted', "if (!isConfirmedLineups(lineups)) {", 'if (false) {'],
  ['M3 own goal counted as player goal', "finite(e?.player_id) === pid && norm(e?.goal_type) !== 'owngoal'", 'finite(e?.player_id) === pid'],
  ['M4 process check marked measured instead of inferred', "claimKind: 'inferred',\n    statement: xgTrigger", "claimKind: 'measured',\n    statement: xgTrigger"],
  ['M5 process min shots lowered to 1', 'const PROCESS_MIN_SHOTS = 10;', 'const PROCESS_MIN_SHOTS = 1;'],
  ['M6 shot side read from the retired is_home name', 'const isHome = s.home === true;', 'const isHome = s.is_home === true;'],
  ['M7 own goals and shootout kicks are counted as shots', 'statsBody.shotmap.filter(countsAsShot)', 'statsBody.shotmap.filter(Boolean)'],
  ['M8 shots with no boolean side counted instead of named', 'if (unsided > 0) {', 'if (false) {'],
  ['M11 every finding claims the better of the chances', 'statement: xgTrigger\n', 'statement: true\n'],
  ['M12 the xG line always says the loser out-created the winner', 'statement: xgGap > 0\n', 'statement: true\n'],
  ['M13 an unusable xG is not disclosed', '...(unreliableXg > 0 ?', '...(false ?'],
  ['M14 a substitute is never found coming on', 'finite(e?.player_in_id) === pid);', 'finite(e?.player_id) === pid);'],
  ['M15 key actors named by the retired player_name field', "add(e.player_id, e.player, e.is_home, 'goal');", "add(e.player_id, e.player_name, e.is_home, 'goal');"],
  ['M16 an unfinalized stored copy is analysed', 'if (copyFinal !== true) {', 'if (false) {'],
  ['M17 every stored copy is read as finalized', "final: obj.customMetadata?.final === 'true' }", 'final: true }'],
  ['M18 the route passes finalized whatever the object says', 'copyFinal: statsObj?.final === true,', 'copyFinal: true,'],
  ['M19 xG reliability is judged on own goals too', 'const unreliableXg = shots.filter(', 'const unreliableXg = statsBody.shotmap.filter('],
  ['M20 estimated xG is trusted', 'finite(s.xg) === null || s.xg_estimated === true', 'finite(s.xg) === null'],
  ['M21 shots fire even when the side with more shots had less xG', 'const shareTrigger = countsStated && (!hasReliableXg || xgGap >= 0);', 'const shareTrigger = countsStated;'],
  ['M22 a shot count is worded whatever the shot module says', 'const countsStated = disagreesWithScore(', 'const countsStated = true || disagreesWithScore('],
  ['M23 shots fire without the shot module saying the count is worth stating', 'const shareTrigger = countsStated && (', 'const shareTrigger = (!hasReliableXg || xgGap >= 0) || ('],
  ['M9 the La Liga label is not mapped', "    'la liga': 'laliga',\n", ''],
  ['M10 the unmeasured conference qualifying label is mapped to a guess', "    'uefa europa conference league': 'conference',\n", "    'uefa europa conference league': 'conference',\n    'uefa europa conference league qualifying': 'conference',\n"],
];

const src = readFileSync(R2_SRC, 'utf8');
let caught = 0;
for (const [name, from, to] of MUTATIONS) {
  const occurrences = src.split(from).length - 1;
  assert.equal(occurrences, 1, `mutation anchor must appear once: ${name}`);
  const tmp = path.join(path.dirname(R2_SRC), `.gio-r2-mutant-${Date.now()}.mjs`);
  writeFileSync(tmp, src.replace(from, to), 'utf8');
  try {
    const res = spawnSync(process.execPath, [HERE], {
      env: { ...process.env, GIO_R2_MODULE: tmp },
      encoding: 'utf8',
    });
    if (res.status === 0) {
      console.error(`MUTANT SURVIVED: ${name}`);
      unlinkSync(tmp); // process.exit skips the finally below, and a mutant copy left in src/ is a file nobody asked for
      process.exit(1);
    }
    caught++;
  } finally {
    unlinkSync(tmp);
  }
}
console.log(`check-gio-r2-depth --mutate: ${caught} of ${MUTATIONS.length} mutants caught`);
