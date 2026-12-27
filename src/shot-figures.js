// The shot figures a writer may state, under each sport's own name.
//
// OWNER, 2026-12-27: shots are not one thing. Soccer separates shots from shots on target. In hockey "shots" are shots on goal.
// Basketball counts field goals and three-pointers. Football has no shot figure. The recap writers were given none of them and
// wrote "3 shots", the number in an example in their own instructions (95 stored recaps outside soccer say exactly that, and the
// soccer ones were checked against ESPN's box score: 289 of 337 shot figures sit in false sentences).
//
// WHERE THE FIGURES COME FROM, read 2026-12-27:
//   soccer      ESPN scoreboard and summary: totalShots, shotsOnTarget
//   basketball  ESPN scoreboard: fieldGoalsMade/Attempted, threePointFieldGoalsMade/Attempted. ESPN summary: the same pairs as "42-107"
//   hockey      ESPN summary: shotsTotal, which is shots on goal (equal to the NHL feed's `sog`: 16 and 42 for TB at FLA, 2026-12-26).
//               The ESPN hockey scoreboard carries saves and no shots. The NHL landing feed carries `sog` per side.
//
// A figure that is not there is not stated, and a side is never given without the other. Nothing here is computed from another number.

import { extractTeamStatistics } from './gio-v1.js';

const FAMILIES = new Set(['soccer', 'hockey', 'basketball']);

const count = v => (/^\d{1,3}$/.test(String(v ?? '').trim()) ? Number(v) : null);
const madeOfAttempted = v => {
  const m = /^(\d{1,3})-(\d{1,3})$/.exec(String(v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2])] : [null, null];
};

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

const shots = n => `${n} shot${n === 1 ? '' : 's'}`;

/**
 * The line a writer is given, or '' when there is nothing it may say.
 * family: 'soccer' | 'hockey' | 'basketball' (anything else gets no line).
 * home, away: { name, stats } with stats in ESPN's list shape.
 */
export function shotFiguresLine(family, { home, away } = {}) {
  if (!FAMILIES.has(family) || !home?.name || !away?.name) return '';
  const h = readFigures(home.stats), a = readFigures(away.stats);
  // Soccer lists the home side first; the others the away side first.
  const sides = family === 'soccer' ? [[home.name, h], [away.name, a]] : [[away.name, a], [home.name, h]];
  const each = fn => sides.map(([name, f]) => `${name} ${fn(f)}`).join('; ');

  if (family === 'soccer') {
    // ESPN sends 0 and 0 where it has no shot data for a competition.
    if (h.shots === null || a.shots === null || h.shots + a.shots === 0) return '';
    const onTarget = h.onTarget !== null && a.onTarget !== null && h.onTarget + a.onTarget > 0;
    const body = each(f => (onTarget ? `${shots(f.shots)}, ${f.onTarget} on target` : shots(f.shots)));
    const rule = onTarget
      ? 'Shots and shots on target are different figures: state each only under the name it has here.'
      : 'Shots on target are not given: state none.';
    return `Shot figures this match: ${body}. ${rule}`;
  }
  if (family === 'hockey') {
    if (h.onGoal === null || a.onGoal === null || h.onGoal + a.onGoal === 0) return '';
    return `Shots on goal this match: ${each(f => String(f.onGoal))}. These are shots on goal: call them that.`;
  }
  const whole = f => f.fgm !== null && f.fga !== null && f.fga > 0 && f.fgm <= f.fga;
  if (!whole(h) || !whole(a)) return '';
  const threes = f => f.tpm !== null && f.tpa !== null && f.tpm <= f.tpa;
  const withThrees = threes(h) && threes(a);
  const body = each(f => `${f.fgm} of ${f.fga} field goals${withThrees ? `, ${f.tpm} of ${f.tpa} three-pointers` : ''}`);
  return `Shooting this match: ${body}. Call these field goals${withThrees ? ' and three-pointers' : ''}, not shots.`;
}

/** The two sides of an ESPN scoreboard competition, for shotFiguresLine. */
export function scoreboardSides(competition) {
  const teams = Array.isArray(competition?.competitors) ? competition.competitors : [];
  const side = which => {
    const t = teams.find(x => x?.homeAway === which);
    return t ? { name: t.team?.shortDisplayName || t.team?.displayName || '', stats: t.statistics } : null;
  };
  return { home: side('home'), away: side('away') };
}

/** The two sides of an ESPN match summary, for shotFiguresLine. Nothing before the start: the summary's list then holds season figures. */
export function summarySides(summary) {
  const { sides } = extractTeamStatistics(summary);
  const side = which => {
    const t = (summary?.boxscore?.teams || []).find(x => x?.homeAway === which);
    return t && sides[which] ? { name: t.team?.shortDisplayName || t.team?.displayName || '', stats: sides[which] } : null;
  };
  return { home: side('home'), away: side('away') };
}
