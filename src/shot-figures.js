// THE ONE PLACE THE RELAY READS AND DEFINES SHOTS. Nothing else in src/ picks a shot figure out of a provider's data or words a shot count for a
// writer; scripts/check-shot-figures.mjs fails when a new read appears anywhere else.
//
// OWNER, 2026-12-27: shots are not one thing, and every session was handling them its own way. "Go with Claude's best recommendations about what
// changes the least. then work on a singular touch point/definition for reading and defining shots".
//
// THE DEFINITION
//   Names   soccer: "shots" and "shots on target". hockey: "shots on goal". basketball: "field goals" and "three-pointers", never "shots".
//           Football and baseball have no shot figure. A golf or tennis "shot" is a stroke; nothing here governs the word.
//   Counts  In a shot-by-shot list, an own goal is not a shot and neither is a kick in a penalty shootout. On target: a goal, a save, or a ball
//           cleared off the line.
//   Source  The totals a writer states come from ESPN (hockey also from the NHL feed's `sog`). A shot-by-shot list (BSD) is for work that needs
//           each shot. Read 2026-12-27 over 38 finished soccer matches: the two agreed on 72 of 76 team totals, and on 76 of 76 on-target
//           figures with a ball cleared off the line counted.
//   When    A soccer or hockey shot count is given to a writer only when it disagrees with the score: the side with more shots is not ahead,
//           has at least twice the other's, and has at least 10 (soccer) or 20 (hockey). Otherwise, and when a figure is missing, the writer is
//           told to state no shot count.
//   Live    The same rule on the score at that moment, and the line says when the figures were read.
//   Depth   Basics only: no shot types and no expected goals from this file.
//   Left    Basketball's field goals are not a shot count and are given as before. A route that passes a provider's statistics through keeps the
//           provider's names.
//
// ESPN'S NAMES: totalShots and shotsOnTarget (soccer), shotsTotal (hockey, which is shots on goal; equal to the NHL feed's `sog`: 16 and 42 for
// TB at FLA, 2026-12-26), fieldGoalsMade/Attempted and threePointFieldGoalsMade/Attempted (basketball; the summary sends each pair as "42-107").
// The ESPN hockey scoreboard carries saves and no shots.

import { extractTeamStatistics } from './gio-v1.js';

const FAMILIES = new Set(['soccer', 'hockey', 'basketball']);

export const WORTH_STATING = { ratio: 2, floor: { soccer: 10, hockey: 20 } };
export const NO_SHOT_COUNT = 'State no shot count for this match.';
/** The names ESPN gives soccer shots, for a route that picks statistics by name. */
export const ESPN_SOCCER_SHOT_FIELDS = ['totalShots', 'shotsOnTarget'];

const count = v => (/^\d{1,3}$/.test(String(v ?? '').trim()) ? Number(v) : null);
const madeOfAttempted = v => {
  const m = /^(\d{1,3})-(\d{1,3})$/.exec(String(v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2])] : [null, null];
};

// ── a shot-by-shot list (BSD's shotmap) ─────────────────────────────────────

export const countsAsShot = s => Boolean(s) && String(s.gtype ?? '').toLowerCase() !== 'own' && String(s.sit ?? '').toLowerCase() !== 'shootout';
export const isOnTarget = s => ['goal', 'save', 'blocked-off-line'].includes(String(s?.type ?? '').toLowerCase());

/** The shots that count, and each side's figures. A shot with no boolean `home` belongs to neither side and is reported in `unsided`. */
export function countShotmap(shotmap) {
  const shots = (Array.isArray(shotmap) ? shotmap : []).filter(countsAsShot);
  const side = isHome => {
    const mine = shots.filter(s => s.home === isHome);
    return { shots: mine.length, onTarget: mine.filter(isOnTarget).length, xg: mine.reduce((t, s) => t + (Number.isFinite(s.xg) ? s.xg : 0), 0) };
  };
  return { shots, home: side(true), away: side(false), unsided: shots.filter(s => typeof s.home !== 'boolean').length };
}

// ── the NHL feed, ESPN's scoreboard and summary, and the relay's /soccer/xg ─

/** Shots on goal of one team block of the NHL feed; null when it is not there. */
export const shotsOnGoal = team => count(team?.sog);

/** feed: the NHL landing (or boxscore) payload. home, away: { name, score }. */
export function nhlSides(feed, home, away, final = true) {
  const side = (team, who) => ({ name: who?.name, score: count(who?.score), stats: [{ name: 'shotsTotal', value: shotsOnGoal(team) }] });
  return { home: side(feed?.homeTeam, home), away: side(feed?.awayTeam, away), final };
}

/** The two sides of an ESPN scoreboard competition. */
export function scoreboardSides(competition) {
  const teams = Array.isArray(competition?.competitors) ? competition.competitors : [];
  const side = which => {
    const t = teams.find(x => x?.homeAway === which);
    return t ? { name: t.team?.shortDisplayName || t.team?.displayName || '', score: count(t.score), stats: t.statistics } : null;
  };
  return { home: side('home'), away: side('away'), final: Boolean(competition?.status?.type?.completed) };
}

/** The two sides of an ESPN match summary. No sides before the start: the summary's list then holds season figures. */
export function summarySides(summary) {
  const competition = summary?.header?.competitions?.[0];
  const { sides, notStarted } = extractTeamStatistics(summary);
  const side = which => {
    const t = (summary?.boxscore?.teams || []).find(x => x?.homeAway === which);
    if (!t || notStarted || !competition?.status?.type) return null;
    const scored = (competition.competitors || []).find(x => x?.homeAway === which);
    return { name: t.team?.shortDisplayName || t.team?.displayName || '', score: count(scored?.score), stats: sides[which] || [] };
  };
  return { home: side('home'), away: side('away'), final: Boolean(competition?.status?.type?.completed) };
}

/** The two sides of the relay's own /soccer/xg payload. */
export function xgRouteSides(payload) {
  const side = t => (t ? { name: t.name, score: count(t.score), stats: ESPN_SOCCER_SHOT_FIELDS.map(name => ({ name, value: t[name] })) } : null);
  return { home: side(payload?.home), away: side(payload?.away), final: payload?._final === true };
}

/** ESPN's statistics list ([{name, displayValue | value}]) as the figures this file knows. */
function readFigures(list) {
  const by = new Map((Array.isArray(list) ? list : []).map(s => [s?.name, s?.displayValue ?? s?.value]));
  const [fgm, fga] = madeOfAttempted(by.get('fieldGoalsMade-fieldGoalsAttempted'));
  const [tpm, tpa] = madeOfAttempted(by.get('threePointFieldGoalsMade-threePointFieldGoalsAttempted'));
  return {
    shots: count(by.get('totalShots')),
    onTarget: count(by.get('shotsOnTarget')),
    onGoal: count(by.get('shotsTotal')),
    fgm: fgm ?? count(by.get('fieldGoalsMade')),
    fga: fga ?? count(by.get('fieldGoalsAttempted')),
    tpm: tpm ?? count(by.get('threePointFieldGoalsMade')),
    tpa: tpa ?? count(by.get('threePointFieldGoalsAttempted')),
  };
}

// ── what a writer is told ───────────────────────────────────────────────────

/** A soccer or hockey count is worth stating only when it disagrees with the score. Each side: { shots, score }. */
export function disagreesWithScore(family, home, away) {
  const floor = WORTH_STATING.floor[family];
  if (floor === undefined || [home?.shots, away?.shots, home?.score, away?.score].some(v => v === null || v === undefined)) return false;
  const [more, less] = home.shots >= away.shots ? [home, away] : [away, home];
  return more.shots >= floor && more.shots >= WORTH_STATING.ratio * less.shots && more.score <= less.score;
}

const shots = n => `${n} shot${n === 1 ? '' : 's'}`;

/** For a line about an EARLIER soccer match, written home-away: the counts of a shot-by-shot list, under the same rule; '' otherwise. */
export function pastMatchShots(shotmap, homeScore, awayScore) {
  const { home, away } = countShotmap(shotmap);
  if (!disagreesWithScore('soccer', { shots: home.shots, score: count(homeScore) }, { shots: away.shots, score: count(awayScore) })) return '';
  return `shots ${home.shots}-${away.shots}, on target ${home.onTarget}-${away.onTarget}`;
}

// A prompt holds one statement about shooting for its match, however many sources carry the figures.
const STATEMENT = /^(Shot figures this match:|Shots on goal this match:|Shooting this match:|State no shot count )/;
export const statesShooting = block => String(block).split('\n').some(l => STATEMENT.test(l));
export const withoutShootingStatement = block => String(block).split('\n').filter(l => !STATEMENT.test(l)).join('\n');
const easternTime = now => now.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).replace(/\u202f/g, ' ');

/**
 * The line a writer is given about shooting, or '' when the sport has none or the sides are unknown.
 * family: 'soccer' | 'hockey' | 'basketball'. home, away: { name, score, stats } with stats in ESPN's list shape.
 * final: false for a match still in play.
 */
export function shotFiguresLine(family, { home, away, final } = {}, now = new Date()) {
  if (!FAMILIES.has(family) || !home?.name || !away?.name) return '';
  const h = readFigures(home.stats), a = readFigures(away.stats);
  // Soccer lists the home side first; the others the away side first.
  const sides = family === 'soccer' ? [[home.name, h], [away.name, a]] : [[away.name, a], [home.name, h]];
  const each = fn => sides.map(([name, f]) => `${name} ${fn(f)}`).join('; ');

  if (family === 'basketball') {
    const whole = f => f.fgm !== null && f.fga !== null && f.fga > 0 && f.fgm <= f.fga;
    if (!whole(h) || !whole(a)) return '';
    const threes = f => f.tpm !== null && f.tpa !== null && f.tpm <= f.tpa;
    const withThrees = threes(h) && threes(a);
    const body = each(f => `${f.fgm} of ${f.fga} field goals${withThrees ? `, ${f.tpm} of ${f.tpa} three-pointers` : ''}`);
    return `Shooting this match: ${body}. Call these field goals${withThrees ? ' and three-pointers' : ''}, not shots.`;
  }

  const figure = family === 'soccer' ? 'shots' : 'onGoal';
  if (!disagreesWithScore(family, { shots: h[figure], score: home.score }, { shots: a[figure], score: away.score })) return NO_SHOT_COUNT;
  const asRead = final === false ? ` The match is still in play: these are the figures at ${easternTime(now)} ET, so say they are so far.` : '';

  if (family === 'hockey') return `Shots on goal this match: ${each(f => String(f.onGoal))}. These are shots on goal: call them that.${asRead}`;
  const onTarget = h.onTarget !== null && a.onTarget !== null && h.onTarget + a.onTarget > 0;
  const body = each(f => (onTarget ? `${shots(f.shots)}, ${f.onTarget} on target` : shots(f.shots)));
  const rule = onTarget
    ? 'Shots and shots on target are different figures: state each only under the name it has here.'
    : 'Shots on target are not given: state none.';
  return `Shot figures this match: ${body}. ${rule}${asRead}`;
}
