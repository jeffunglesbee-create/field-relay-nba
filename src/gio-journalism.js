/**
 * gio-journalism.js — Archive-backed, nimble, click-for-claim GIO journalism (`field.gio.journalism.v1`).
 *
 * Pull-only, read-only over D1 `ARCHIVE_DB` (`regular_season_games` + `briefs`).
 * Connects three layers of the GIO pipeline:
 *   1. Archive-backed analyses: outlier percentiles, rematch/prior-brief callbacks, expectation vs. delivery, and team beat notebooks.
 *   2. Nimble, well-spoken shaping: story shape classification, single-angle pruning, numeral budgeting (<= 3 numerals total),
 *      and weaving competing explanations (`alternatives`) into natural editorial caveats.
 *   3. Click-for-claim receipts: every clause carries its full structured receipt (measured vs. inferred, standing, method,
 *      sample, archive window, source-attributed facts, alternatives, freshness, and limits).
 */

import { loadSoccerR2Enrichment } from './gio-r2-depth.js';

const OUTLIER_MIN_SAMPLE = 10;
const NOTEBOOK_MIN_SAMPLE = 5;
const NUMERAL_BUDGET_DEFAULT = 3;

const SHAPE_LABELS = {
  wire_to_wire: 'Wire to wire',
  late_heist: 'Late heist',
  second_half_separation: 'Second-half separation',
  rematch_flip: 'Rematch flip',
  quiet_crack: 'Quiet crack',
  level_finish: 'Level finish',
  routine_hold: 'Routine hold',
};

const norm = (s) => String(s ?? '').trim().toLowerCase();

// A team name's possessive: "Wizards'" and "Heat's". Most short NBA/NHL/MLB names end in s ("Wizards's" is wrong).
const possessive = (name) => (/s$/i.test(String(name)) ? `${name}'` : `${name}'s`);

const finite = (v) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null;
};

export function countNumerals(text) {
  return String(text ?? '')
    .split(/\s+/)
    .filter((w) => /\d/.test(w))
    .length;
}

function sentence(s) {
  const t = String(s ?? '').trim();
  if (!t) return '';
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

// A sentence ends at ".", "!" or "?" followed by a space or the end of the text. A "." inside a number ("22.0 PPG") or after a name suffix
// ("Michael Porter Jr.") does not end it: the live archive's briefs carry decimals in about one in five (2026-12-27, measured on D1), and
// the first version cut "averages 22.0 PPG" to "averages 22." in a served sentence.
const NOT_A_SENTENCE_END = /\b(?:Jr|Sr|St|Dr|Mr|Mrs|Ms|vs|No)\.$/;
// A capital letter standing alone before the "." is an initial ("R. Kavuma-Mcqueen", "Á. Berenguer", "D.C. United", "U.S. Bank Stadium",
// "Allen E. Paulson Stadium"), so it does not end the sentence either: on 2026-12-31 the route served `FIELD noted: "R."` and
// "... defeating Atlanta 28-14 at U.S." as whole quotes. The lone capital that does end a sentence in the stored write-ups names a group
// or a division ("the top spot in Group C.", "standing in Serie A."): 24 of the 12,020 quotable write-ups read that day, and those stay ends.
const AN_INITIAL = /(?:^|[^\p{L}\p{N}_])\p{Lu}\.$/u;
const A_LETTERED_NAME = /(?:^|[^\p{L}\p{N}_])(?:Group|Serie)\s\p{Lu}\.$/u;
function firstSentence(text) {
  const t = String(text ?? '').trim();
  const end = /[.!?](?=\s|$)/g;
  let m;
  while ((m = end.exec(t)) !== null) {
    const head = t.slice(0, m.index + 1);
    if (m[0] === '.' && NOT_A_SENTENCE_END.test(head)) continue;
    if (m[0] === '.' && AN_INITIAL.test(head) && !A_LETTERED_NAME.test(head)) continue;
    return head.trim();
  }
  return t;
}

function sameMatchup(a, b) {
  if (norm(a.sport) !== norm(b.sport)) return false;
  const ah = norm(a.home), aa = norm(a.away);
  const bh = norm(b.home), ba = norm(b.away);
  return (ah === bh && aa === ba) || (ah === ba && aa === bh);
}

function winnerAndLoser(g) {
  const hs = finite(g.home_score ?? g.homeScore);
  const as = finite(g.away_score ?? g.awayScore);
  if (hs === null || as === null) return null;
  if (hs > as) return { winner: g.home, loser: g.away, margin: hs - as };
  if (as > hs) return { winner: g.away, loser: g.home, margin: as - hs };
  return null;
}

function dateBounds(games) {
  const dates = games
    .map((g) => String(g.date ?? '').slice(0, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (!dates.length) return { from: null, to: null, label: 'archived slate' };
  const from = dates[0];
  const to = dates[dates.length - 1];
  return { from, to, label: from === to ? from : `${from} to ${to}` };
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Extract pre-game implied home win probability (0..1) from an archive row's `opening_odds` JSON or numeric field.
 * Fails closed to null when absent or unparseable.
 */
export function parseImpliedHomeWinProb(row) {
  const direct = finite(row?.impliedHomeWinProb ?? row?.implied_home_win_prob);
  if (direct !== null && direct > 0 && direct < 1) return direct;
  const raw = row?.opening_odds;
  if (!raw) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const nested = finite(obj?.impliedWinProb?.home ?? obj?.homeWinProb ?? obj?.home_prob);
  if (nested !== null && nested > 0 && nested < 1) return nested;

  const mlHome = finite(obj?.moneyline?.home ?? obj?.homeML ?? obj?.home_ml);
  const mlAway = finite(obj?.moneyline?.away ?? obj?.awayML ?? obj?.away_ml);
  if (mlHome !== null && mlAway !== null && mlHome !== 0 && mlAway !== 0) {
    const toProb = (ml) => (ml < 0 ? (-ml) / (-ml + 100) : 100 / (ml + 100));
    const pH = toProb(mlHome);
    const pA = toProb(mlAway);
    const sum = pH + pA;
    if (sum > 0) return Number((pH / sum).toFixed(4));
  }
  return null;
}

function sourceRef(from, field, fetchedAt) {
  return { provider: 'field_archive', from, field, fetchedAt };
}

// ── 1. Archive-backed analyses ───────────────────────────────────────────────

export function computeArchiveOutlier(game, peers, assembledAt) {
  const hs = finite(game.home_score ?? game.homeScore);
  const as = finite(game.away_score ?? game.awayScore);
  if (hs === null || as === null) {
    return { status: 'unavailable', reason: 'game has no final score in the archive' };
  }
  const sameSport = peers.filter((p) => norm(p.sport) === norm(game.sport) && String(p.id) !== String(game.id));
  if (sameSport.length < OUTLIER_MIN_SAMPLE) {
    return { status: 'insufficient', have: sameSport.length, need: OUTLIER_MIN_SAMPLE };
  }
  const bounds = dateBounds([game, ...sameSport]);
  const league = game.league || String(game.sport || '').toUpperCase();
  const peak = finite(game.drama_peak ?? game.dramaPeak);
  const fetchedAt = game.finalized_at || game.updated_at || assembledAt;

  if (peak !== null) {
    const peerPeaks = sameSport.map((p) => finite(p.drama_peak ?? p.dramaPeak)).filter((v) => v !== null);
    if (peerPeaks.length < OUTLIER_MIN_SAMPLE) {
      return { status: 'insufficient', have: peerPeaks.length, need: OUTLIER_MIN_SAMPLE };
    }
    const higher = peerPeaks.filter((p) => p > peak).length;
    const pct = Math.round((100 * (peerPeaks.length - higher)) / peerPeaks.length);
    if (pct < 85) {
      return { status: 'nothing_notable', why: `drama peak ${Math.round(peak)} sits at ${pct}% of ${peerPeaks.length} archived ${league} games` };
    }
    return {
      status: 'found',
      claimKind: 'measured',
      statement: `Few nights on the ${league} archive matched this finish — it cleared ${pct} percent of stored games`,
      standing: 'Measured from the archive record.',
      method: { name: 'archive drama and margin percentile', version: 1, needs: OUTLIER_MIN_SAMPLE },
      sample: peerPeaks.length,
      window: bounds.label,
      facts: [
        { statement: `Drama peak reached ${Math.round(peak)}`, sources: [sourceRef('D1 regular_season_games', 'drama_peak', fetchedAt)] },
        { statement: `Ranked higher than ${peerPeaks.length - higher} of ${peerPeaks.length} archived ${league} games (${bounds.label})`, sources: [sourceRef('D1 regular_season_games', 'drama_peak', assembledAt)] },
      ],
      alternatives: [],
      asOf: fetchedAt,
      limits: [`Compared only against the ${peerPeaks.length} archived ${league} matches carrying drama traces.`],
    };
  }

  const margin = Math.abs(hs - as);
  const peerMargins = sameSport
    .map((p) => {
      const ph = finite(p.home_score ?? p.homeScore);
      const pa = finite(p.away_score ?? p.awayScore);
      return ph !== null && pa !== null ? Math.abs(ph - pa) : null;
    })
    .filter((v) => v !== null);
  if (peerMargins.length < OUTLIER_MIN_SAMPLE) {
    return { status: 'insufficient', have: peerMargins.length, need: OUTLIER_MIN_SAMPLE };
  }
  const wider = peerMargins.filter((m) => m > margin).length;
  const pct = Math.round((100 * (peerMargins.length - wider)) / peerMargins.length);
  if (pct < 85 || margin === 0) {
    return { status: 'nothing_notable', why: `margin ${margin} is routine within ${peerMargins.length} archived ${league} games` };
  }
  return {
    status: 'found',
    claimKind: 'measured',
    statement: `By the end it was one of the widest gaps in the ${league} archive, finishing past ${pct} percent of stored results`,
    standing: 'Measured from the archive record.',
    method: { name: 'archive drama and margin percentile', version: 1, needs: OUTLIER_MIN_SAMPLE },
    sample: peerMargins.length,
    window: bounds.label,
    facts: [
      { statement: `Final margin was ${margin}`, sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', fetchedAt)] },
      { statement: `Wider than ${peerMargins.length - wider} of ${peerMargins.length} archived ${league} finals (${bounds.label})`, sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', assembledAt)] },
    ],
    alternatives: [],
    asOf: fetchedAt,
    limits: [`Measured across ${peerMargins.length} archived ${league} finals (${bounds.label}).`],
  };
}

// Brief types that are not coverage of how a meeting went: a line written while the game was on (a score at 2:15 of the fourth) and a
// preview written before it. The callback says "when FIELD covered their meeting ... the note was", so it quotes neither. Found on the
// live archive 2026-12-27: Grizzlies at Clippers quoted "Grizzlies lead the Clippers 81-67", a mid-game line, as the note of the meeting.
export const CALLBACK_SKIPPED_BRIEF_TYPES = ['game_live', 'pre_game', 'pre_game_overwritten'];

export function computeRematchMemory(game, peers, priorBriefs, assembledAt) {
  const gameDate = String(game.date ?? '').slice(0, 10);
  const priors = peers
    .filter((p) => String(p.id) !== String(game.id) && String(p.date ?? '').slice(0, 10) < gameDate && sameMatchup(game, p))
    .filter((p) => finite(p.home_score ?? p.homeScore) !== null && finite(p.away_score ?? p.awayScore) !== null)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));

  if (!priors.length) {
    return { analysis: { status: 'not_applicable', why: 'no earlier meeting between these teams sits in the archive' }, callback: null, flipped: false };
  }

  const latest = priors[0];
  const latestDate = String(latest.date).slice(0, 10);
  const priorWin = winnerAndLoser(latest);
  const nowWin = winnerAndLoser(game);
  const flipped = Boolean(priorWin && nowWin && norm(priorWin.winner) !== norm(nowWin.winner));

  let statement;
  if (nowWin && flipped) {
    statement = `${nowWin.winner} turned the earlier script on ${nowWin.loser} after dropping their previous meeting on ${latestDate}`;
  } else if (nowWin) {
    statement = `${nowWin.winner} found the same answer against ${nowWin.loser} that worked when they met on ${latestDate}`;
  } else {
    statement = `${game.home} and ${game.away} stayed level this time after their earlier meeting on ${latestDate}`;
  }

  const priorIds = new Set(
    priors.flatMap((p) => [String(p.id ?? ''), String(p.espn_event_id ?? '')]).filter(Boolean)
  );
  const matchingBrief = (priorBriefs || [])
    .filter((b) => b && b.brief_text && String(b.brief_text).trim() && priorIds.has(String(b.game_id ?? '')) && !CALLBACK_SKIPPED_BRIEF_TYPES.includes(String(b.brief_type ?? '')))
    .sort((a, b) => String(b.created_at ?? b.date ?? '').localeCompare(String(a.created_at ?? a.date ?? '')))[0] || null;

  // The meeting's date is the archived game's, the same one the lead names. The briefs table's own `date` is the day the brief was filed
  // (a pre-game note for the 2026-12-10 game is dated 2026-12-11 there), so using it put two dates for one meeting in one brief.
  const meeting = matchingBrief
    ? priors.find((p) => [String(p.id ?? ''), String(p.espn_event_id ?? '')].includes(String(matchingBrief.game_id)))
    : null;
  const callback = matchingBrief
    ? {
        gameId: String(matchingBrief.game_id),
        date: String(meeting.date).slice(0, 10),
        briefType: matchingBrief.brief_type || 'game_recap',
        excerpt: firstSentence(matchingBrief.brief_text),
        fetchedAt: matchingBrief.updated_at || matchingBrief.created_at || assembledAt,
      }
    : null;

  const bounds = dateBounds([game, ...priors]);
  const asOf = latest.finalized_at || latest.updated_at || assembledAt;

  return {
    flipped,
    callback,
    analysis: {
      status: 'found',
      claimKind: 'measured',
      statement,
      standing: 'Measured from the archive record.',
      method: { name: 'archived prior meetings and brief callback', version: 1, needs: 1 },
      sample: priors.length,
      window: bounds.label,
      facts: [
        {
          statement: `Earlier archive meeting on ${latestDate} finished ${latest.home} ${latest.home_score ?? latest.homeScore}, ${latest.away} ${latest.away_score ?? latest.awayScore}`,
          sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', asOf)],
        },
        {
          statement: `Tonight finished ${game.home} ${game.home_score ?? game.homeScore}, ${game.away} ${game.away_score ?? game.awayScore}`,
          sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', game.finalized_at || assembledAt)],
        },
      ],
      alternatives: [],
      asOf,
      limits: priors.length === 1
        ? ['One prior archived meeting between these teams was available.']
        : [`Read across ${priors.length} earlier archived meetings (${bounds.label}).`],
    },
  };
}

/**
 * Team-level (non-rematch) prior brief callbacks: pulls each side's most recent finalized prior game against
 * another opponent that holds a post-game brief in D1 `briefs`, dated strictly by that game's own date.
 */
export function computeTeamBriefCallbacks(game, peers, priorBriefs, assembledAt) {
  const gameDate = String(game.date ?? '').slice(0, 10);
  const out = [];
  for (const teamName of [game.home, game.away]) {
    const tNorm = norm(teamName);
    if (!tNorm) continue;
    const teamPriors = peers
      .filter((p) =>
        String(p.id) !== String(game.id)
        && String(p.date ?? '').slice(0, 10) < gameDate
        && norm(p.sport) === norm(game.sport)
        && !sameMatchup(game, p)
        && (norm(p.home) === tNorm || norm(p.away) === tNorm)
      )
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));

    for (const priorGame of teamPriors.slice(0, 3)) {
      const ids = [String(priorGame.id ?? ''), String(priorGame.espn_event_id ?? '')].filter(Boolean);
      const brief = (priorBriefs || [])
        .filter((b) =>
          b && b.brief_text && String(b.brief_text).trim()
          && ids.includes(String(b.game_id ?? ''))
          && !CALLBACK_SKIPPED_BRIEF_TYPES.includes(String(b.brief_type ?? ''))
        )
        .sort((a, b) => String(b.created_at ?? b.date ?? '').localeCompare(String(a.created_at ?? a.date ?? '')))[0] || null;
      if (brief) {
        const opponent = norm(priorGame.home) === tNorm ? priorGame.away : priorGame.home;
        out.push({
          team: teamName,
          gameId: String(brief.game_id),
          date: String(priorGame.date).slice(0, 10),
          opponent,
          briefType: brief.brief_type || 'game_recap',
          excerpt: firstSentence(brief.brief_text),
          fetchedAt: isoStamp(brief.updated_at || brief.created_at || assembledAt),
        });
        break;
      }
    }
  }
  return out;
}

export function computeExpectationDelivery(game, peers, assembledAt) {
  const hs = finite(game.home_score ?? game.homeScore);
  const as = finite(game.away_score ?? game.awayScore);
  const homeProb = parseImpliedHomeWinProb(game);
  if (hs === null || as === null) {
    return { status: 'unavailable', reason: 'game has no final score in the archive', upset: false };
  }
  if (homeProb === null) {
    return { status: 'not_applicable', why: 'no pre-game implied probability was archived for this match', upset: false };
  }
  const favIsHome = homeProb >= 0.5;
  const favTeam = favIsHome ? game.home : game.away;
  const dogTeam = favIsHome ? game.away : game.home;
  const favProb = favIsHome ? homeProb : 1 - homeProb;
  const dogWon = favIsHome ? as > hs : hs > as;
  const probPct = Math.round(favProb * 100);
  const fetchedAt = game.finalized_at || game.updated_at || assembledAt;
  const league = game.league || String(game.sport || '').toUpperCase();

  if (dogWon && favProb >= 0.62) {
    return {
      status: 'found',
      upset: true,
      claimKind: 'inferred',
      statement: `${dogTeam} flipped a game the market had leaned cleanly toward ${favTeam}`,
      standing: 'Inferred from the record; 2 alternatives remain open.',
      method: { name: 'pre-game market expectation against archived outcome', version: 1, needs: 1 },
      sample: 1,
      window: String(game.date || '').slice(0, 10),
      facts: [
        { statement: `Pre-game market implied ${favTeam} at ${probPct}% to win`, sources: [sourceRef('D1 regular_season_games', 'opening_odds', fetchedAt)] },
        { statement: `Final score: ${game.home} ${hs}, ${game.away} ${as}`, sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', fetchedAt)] },
      ],
      alternatives: [
        { explanation: 'single-game shooting or finishing variance', status: 'untested', evidence: null },
        { explanation: 'late lineup availability after the line was captured', status: 'untested', evidence: null },
      ],
      asOf: fetchedAt,
      limits: ['Compares closing market expectation with the final score only; shot quality is untested here.'],
    };
  }

  const peak = finite(game.drama_peak ?? game.dramaPeak);
  const peerPeaks = peers
    .filter((p) => norm(p.sport) === norm(game.sport) && String(p.id) !== String(game.id))
    .map((p) => finite(p.drama_peak ?? p.dramaPeak))
    .filter((v) => v !== null);

  if (peak !== null && favProb <= 0.56 && peerPeaks.length >= OUTLIER_MIN_SAMPLE) {
    const med = median(peerPeaks);
    if (med > 0 && peak < med * 0.55) {
      const dramaFact = `Archived drama peak was ${Math.round(peak)} against a ${Math.round(med)} league median`;
      return {
        status: 'found',
        upset: false,
        claimKind: 'inferred',
        statement: 'Priced like a toss-up, this one never found real late tension',
        standing: 'Inferred from the record; one alternative remains open.',
        method: { name: 'pre-game market expectation against archived outcome', version: 1, needs: OUTLIER_MIN_SAMPLE },
        sample: peerPeaks.length,
        window: String(game.date || '').slice(0, 10),
        facts: [
          { statement: `Pre-game market implied ${favTeam} at ${probPct}% to win`, sources: [sourceRef('D1 regular_season_games', 'opening_odds', fetchedAt)] },
          { statement: dramaFact, sources: [sourceRef('D1 regular_season_games', 'drama_peak', fetchedAt)] },
        ],
        alternatives: [
          { explanation: 'an early burst that settled the game before the stretch', status: 'still possible', evidence: dramaFact },
        ],
        asOf: fetchedAt,
        limits: [`Drama median computed from ${peerPeaks.length} archived ${league} games.`],
      };
    }
  }

  return { status: 'nothing_notable', why: 'result fell within ordinary pre-game market expectation', upset: false };
}

export function computeBeatNotebook(teamName, game, peers, assembledAt) {
  const tNorm = norm(teamName);
  const gameDate = String(game.date ?? '').slice(0, 10);
  const hs = finite(game.home_score ?? game.homeScore);
  const as = finite(game.away_score ?? game.awayScore);
  if (hs === null || as === null) return [];

  const involves = (g) => norm(g.sport) === norm(game.sport) && (norm(g.home) === tNorm || norm(g.away) === tNorm);
  const marginOf = (g) => {
    const ghs = finite(g.home_score ?? g.homeScore);
    const gas = finite(g.away_score ?? g.awayScore);
    if (ghs === null || gas === null) return null;
    return norm(g.home) === tNorm ? ghs - gas : gas - ghs;
  };
  const isHome = (g) => norm(g.home) === tNorm;

  const priors = peers
    .filter((p) => String(p.id) !== String(game.id) && String(p.date ?? '').slice(0, 10) < gameDate && involves(p))
    .filter((p) => marginOf(p) !== null)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  if (priors.length < NOTEBOOK_MIN_SAMPLE) return [];

  const bounds = dateBounds(priors);
  const asOf = priors[0].finalized_at || priors[0].updated_at || assembledAt;
  const tonightMargin = marginOf(game);
  const tonightHome = isHome(game);
  const threads = [];

  // 1. Home vs. road split
  const homes = priors.filter(isHome);
  const roads = priors.filter((p) => !isHome(p));
  if (homes.length >= 3 && roads.length >= 3) {
    const avgH = homes.reduce((s, p) => s + marginOf(p), 0) / homes.length;
    const avgR = roads.reduce((s, p) => s + marginOf(p), 0) / roads.length;
    if (avgH - avgR >= 5) {
      let verdict = 'open';
      if ((tonightHome && tonightMargin > 0) || (!tonightHome && tonightMargin < 0)) verdict = 'confirmed';
      else if ((!tonightHome && tonightMargin > 0) || (tonightHome && tonightMargin < 0)) verdict = 'broken';

      let summary;
      if (verdict === 'broken' && !tonightHome) {
        summary = `${teamName} had been a different side away from home, which makes taking this one on the road stand out`;
      } else if (verdict === 'broken' && tonightHome) {
        summary = `${teamName} had protected home floor cleanly since ${bounds.from}, making a slip here a break in pattern`;
      } else if (verdict === 'confirmed' && !tonightHome) {
        summary = `Road games have kept pulling ${teamName} backward across the archived run`;
      } else {
        summary = `${teamName} continues to play with a clear home-venue edge across the archived run`;
      }
      threads.push({ team: teamName, topic: 'Home and road split', summary, verdict, sample: priors.length, window: bounds.label, asOf });
    }
  }

  // 2. Recent form drift (>= 8 prior games: compare earlier half against last 4)
  if (priors.length >= 8) {
    const splitAt = priors.length - 4;
    const earlier = priors.slice(0, splitAt).reduce((s, p) => s + marginOf(p), 0) / splitAt;
    const recent = priors.slice(splitAt).reduce((s, p) => s + marginOf(p), 0) / 4;
    if (Math.abs(recent - earlier) >= 4.5) {
      const rising = recent > earlier;
      let verdict = 'open';
      if ((rising && tonightMargin > 0) || (!rising && tonightMargin < 0)) verdict = 'confirmed';
      else if ((rising && tonightMargin < 0) || (!rising && tonightMargin > 0)) verdict = 'broken';

      let summary;
      if (rising && verdict === 'confirmed') summary = `${possessive(teamName)} recent climb in scoring margin held up again tonight`;
      else if (rising && verdict === 'broken') summary = `A climb in ${possessive(teamName)} scoring margin stalled tonight`;
      else if (!rising && verdict === 'broken') summary = `${teamName} snapped a recent slide in scoring margin that had followed them through the archive`;
      else summary = `${possessive(teamName)} recent fade in scoring margin carried straight into tonight`;

      threads.push({ team: teamName, topic: 'Recent form drift', summary, verdict, sample: priors.length, window: bounds.label, asOf });
    }
  }

  // 3. Close-game pattern. Only the final margin is read, so a sentence here never says how a game finished or who led late.
  // A draw counts as close and as not won: the two sentences for it say "not won", never "lost".
  const sNorm = norm(game.sport);
  const closeBar = ['nba', 'wnba', 'cbb'].includes(sNorm) ? 6 : ['nfl', 'cfb'].includes(sNorm) ? 7 : 1;
  const closePriors = priors.filter((p) => Math.abs(marginOf(p)) <= closeBar);
  if (closePriors.length >= 4) {
    const closeWins = closePriors.filter((p) => marginOf(p) > 0).length;
    const closeLosses = closePriors.filter((p) => marginOf(p) < 0).length;
    const tonightClose = Math.abs(tonightMargin) <= closeBar;

    if (closeWins >= closePriors.length - 1) {
      const verdict = !tonightClose ? 'open' : tonightMargin > 0 ? 'confirmed' : 'broken';
      const summary =
        verdict === 'broken' ? `${teamName} had been winning close games across the archive but did not win this one`
        : verdict === 'confirmed' ? `${teamName} won another close game`
        : `${teamName} has built a habit of winning close games across the archive`;
      threads.push({ team: teamName, topic: 'Close wins', summary, verdict, sample: closePriors.length, window: bounds.label, asOf });
    } else if (closeLosses >= closePriors.length - 1) {
      const verdict = !tonightClose ? 'open' : tonightMargin > 0 ? 'broken' : 'confirmed';
      const summary =
        verdict === 'broken' ? `${teamName} had been losing close games across the archive before winning this one`
        : verdict === 'confirmed' ? `${teamName} again failed to win a close game, extending an archived pattern`
        : `Close games have repeatedly gone against ${teamName} in the archive`;
      threads.push({ team: teamName, topic: 'Close losses', summary, verdict, sample: closePriors.length, window: bounds.label, asOf });
    }
  }

  return threads.slice(0, 3);
}

// ── 2. Nimble & well-spoken editorial shaping + click-for-claim assembly ─────

// The two labels that once read the drama peak are chosen without it (open decision B1; owner, 2027-01-01: "B1-B5, picks approved"). This function reads
// no drama figure: "Late heist" is a market upset the row says went past regulation, and "Wire to wire" is a win by 15 or more with the winner ahead
// after every period. The archive row carries `went_to_ot` and no period scores, so today it can show the first and not the second.
export function classifyStoryShape(game, { rematchFlipped = false, marketUpset = false, threads = [] } = {}) {
  const hsRead = finite(game.home_score ?? game.homeScore);
  const asRead = finite(game.away_score ?? game.awayScore);
  const hs = hsRead ?? 0;
  const as = asRead ?? 0;
  const margin = Math.abs(hs - as);
  // A level final score is nobody's hold (owner, 2026-12-31: a label for drawn matches). Only a score that was read counts: the margin
  // above reads a missing score as 0, and a row with no score is not a draw.
  const level = hsRead !== null && asRead !== null && hsRead === asRead;
  const broken = threads.some((t) => t.verdict === 'broken');
  // "Late" is what the row stores: `went_to_ot` is 1. A row that says 0, or does not say, proves nothing.
  const pastRegulation = finite(game.went_to_ot ?? game.wentToOt) === 1;

  const hls = Array.isArray(game.homeLinescores) ? game.homeLinescores : [];
  const als = Array.isArray(game.awayLinescores) ? game.awayLinescores : [];
  let secondHalfSurge = false;
  if (hls.length >= 4 && als.length >= 4) {
    const h1 = hls[0] + hls[1];
    const a1 = als[0] + als[1];
    const h2 = hls.slice(2).reduce((s, n) => s + n, 0);
    const a2 = als.slice(2).reduce((s, n) => s + n, 0);
    secondHalfSurge = Math.abs((h2 - a2) - (h1 - a1)) >= 14;
  }
  // "Ahead after every period" is read from the period scores. A row without them, with lists of different lengths, or with a period score that is
  // not a number, proves nothing (a running total that is not a number is never greater).
  let aheadAfterEveryPeriod = false;
  if (hls.length > 0 && hls.length === als.length) {
    const [winner, loser] = hs > as ? [hls, als] : [als, hls];
    let w = 0;
    let l = 0;
    aheadAfterEveryPeriod = winner.every((n, i) => { w += finite(n) ?? NaN; l += finite(loser[i]) ?? NaN; return w > l; });
  }

  // The level label takes only the default's place: any other label still wins, so a draw that ends a habit of close wins stays a quiet crack.
  let key = level ? 'level_finish' : 'routine_hold';
  if (marketUpset && pastRegulation) key = 'late_heist';
  else if (rematchFlipped) key = 'rematch_flip';
  else if (secondHalfSurge) key = 'second_half_separation';
  else if (broken && margin <= 6) key = 'quiet_crack';
  else if (margin >= 15 && aheadAfterEveryPeriod) key = 'wire_to_wire';

  return { key, label: SHAPE_LABELS[key] };
}

export function enforceNumeralBudget(clauses, maxTotal = NUMERAL_BUDGET_DEFAULT) {
  const kept = [];
  let used = 0;
  for (const c of clauses) {
    const n = countNumerals(c.text);
    if (kept.length === 0 || used + n <= maxTotal) {
      kept.push(c);
      used += n;
    }
  }
  return { clauses: kept, numeralCount: used, numeralBudget: maxTotal };
}

function receiptOfAnalysis(a) {
  return {
    claimKind: a.claimKind,
    standing: a.standing,
    method: a.method,
    sample: a.sample,
    window: a.window,
    facts: a.facts,
    alternatives: a.alternatives,
    asOf: a.asOf,
    limits: a.limits,
  };
}

// D1's datetime('now') writes "YYYY-MM-DD HH:MM:SS" in UTC with no zone mark (finalized_at, created_at,
// updated_at on the archive's rows). A receipt's asOf and a source's fetchedAt are served as ISO-8601
// instants, so the stamps are marked UTC here, at the one place rows enter the assembler.
const isoStamp = (v) => {
  if (typeof v !== 'string') return v;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)$/.exec(v.trim());
  return m ? `${m[1]}T${m[2]}Z` : v;
};
const withIsoStamps = (row) => (row && typeof row === 'object'
  ? { ...row, finalized_at: isoStamp(row.finalized_at), updated_at: isoStamp(row.updated_at), created_at: isoStamp(row.created_at) }
  : row);

export function perClauseNumeralOk(clauses) {
  return (clauses || []).every((c) => countNumerals(c?.text) <= 1);
}

export function assembleGioJournalism({ game: gameRow, peers: peerRows = [], priorBriefs: briefRows = [], r2Enrichment = null, assembledAt = new Date().toISOString() }) {
  const game = withIsoStamps(gameRow);
  const peers = peerRows.map(withIsoStamps);
  const priorBriefs = briefRows.map(withIsoStamps);
  const sameSportPeers = peers.filter((p) => norm(p.sport) === norm(game.sport));
  const bounds = dateBounds([game, ...sameSportPeers]);
  const league = game.league || String(game.sport || '').toUpperCase();
  const fetchedAt = game.finalized_at || game.updated_at || assembledAt;

  const outlier = computeArchiveOutlier(game, sameSportPeers, assembledAt);
  const { analysis: rematch, callback, flipped: rematchFlipped } = computeRematchMemory(game, sameSportPeers, priorBriefs, assembledAt);
  const teamCallbacks = computeTeamBriefCallbacks(game, sameSportPeers, priorBriefs, assembledAt);
  const delivery = computeExpectationDelivery(game, sameSportPeers, assembledAt);
  const process = r2Enrichment?.process || { status: 'not_applicable', why: 'no R2 process record supplied' };
  const actorMemory = Array.isArray(r2Enrichment?.actorMemory) ? r2Enrichment.actorMemory : [];
  const r2Threads = Array.isArray(r2Enrichment?.r2Threads) ? r2Enrichment.r2Threads : [];

  const homeThreads = computeBeatNotebook(game.home, game, sameSportPeers, assembledAt);
  const awayThreads = computeBeatNotebook(game.away, game, sameSportPeers, assembledAt);
  const threads = [...homeThreads, ...awayThreads, ...r2Threads];

  const storyShape = classifyStoryShape(game, {
    rematchFlipped,
    marketUpset: Boolean(delivery.upset),
    threads,
  });

  const brokenThread = threads.find((t) => t.verdict === 'broken') || null;
  const confirmedThread = threads.find((t) => t.verdict === 'confirmed') || null;

  const rawClauses = [];
  let cid = 1;
  const nextId = () => `c${cid++}`;

  const pushAnalysis = (analysis, role) => {
    const receipt = receiptOfAnalysis(analysis);
    rawClauses.push({ id: nextId(), text: sentence(analysis.statement), role, receipt });
    const openAlt = (analysis.alternatives || []).find((alt) => alt.status !== 'ruled out');
    if (openAlt) {
      rawClauses.push({
        id: nextId(),
        text: `Still worth weighing: ${openAlt.explanation.replace(/\.$/, '')}.`,
        role: 'caveat',
        receipt,
      });
    }
  };

  const pushThread = (thread, role) => {
    const receipt = {
      claimKind: 'measured',
      standing: `Tracked across ${thread.sample} archived ${league} games.`,
      method: { name: 'team archive beat notebook', version: 1, needs: NOTEBOOK_MIN_SAMPLE },
      sample: thread.sample,
      window: thread.window,
      facts: [{ statement: `${thread.topic} — ${thread.summary} (${thread.verdict})`, sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', fetchedAt)] }],
      alternatives: [],
      asOf: thread.asOf,
      limits: [`Based strictly on ${thread.sample} archived games (${thread.window}).`],
    };
    rawClauses.push({ id: nextId(), text: sentence(thread.summary), role, receipt });
  };

  // Angle selection: ONE sharpest primary lead
  if (brokenThread) {
    pushThread(brokenThread, 'lead');
  } else if (delivery.status === 'found') {
    pushAnalysis(delivery, 'lead');
  } else if (process.status === 'found') {
    pushAnalysis(process, 'lead');
  } else if (rematch.status === 'found') {
    pushAnalysis(rematch, 'lead');
  } else if (outlier.status === 'found') {
    pushAnalysis(outlier, 'lead');
  } else {
    const wl = winnerAndLoser(game);
    const text = wl
      ? `${wl.winner} took care of ${wl.loser} without breaking from the season's ordinary pattern.`
      : `${game.home} and ${game.away} finished level without an archived outlier to separate them.`;
    rawClauses.push({
      id: nextId(),
      text,
      role: 'lead',
      receipt: {
        claimKind: 'measured',
        standing: 'Measured from the game result; no archive outlier or shift cleared the bar.',
        method: { name: 'archive editorial check', version: 1, needs: 1 },
        sample: Math.max(1, sameSportPeers.length),
        window: bounds.label,
        facts: [{ statement: `Final score: ${game.home} ${game.home_score ?? game.homeScore}, ${game.away} ${game.away_score ?? game.awayScore}`, sources: [sourceRef('D1 regular_season_games', 'home_score,away_score', fetchedAt)] }],
        alternatives: [],
        asOf: fetchedAt,
        limits: ['No archive outlier, upset, or team shift cleared the reporting threshold.'],
      },
    });
  }

  // Beat writer callback to FIELD's own prior brief (head-to-head rematch first, else most recent team brief)
  if (callback && callback.excerpt) {
    rawClauses.push({
      id: nextId(),
      text: `When FIELD covered their meeting on ${callback.date}, the note was simple: "${callback.excerpt}"`,
      role: 'callback',
      receipt: {
        claimKind: 'measured',
        standing: "Quoted directly from FIELD's own archived brief.",
        method: { name: 'prior brief callback', version: 1, needs: 1 },
        sample: 1,
        window: callback.date,
        facts: [{ statement: `Archived ${callback.briefType} (${callback.date}): "${callback.excerpt}"`, sources: [sourceRef('D1 briefs', 'brief_text', callback.fetchedAt)] }],
        alternatives: [],
        asOf: callback.fetchedAt,
        limits: ["Reflects FIELD's stored brief from that earlier meeting."],
      },
    });
  } else if (teamCallbacks.length > 0 && teamCallbacks[0].excerpt) {
    const tcb = teamCallbacks[0];
    rawClauses.push({
      id: nextId(),
      text: `In ${possessive(tcb.team)} previous outing against ${tcb.opponent} on ${tcb.date}, FIELD noted: "${tcb.excerpt}"`,
      role: 'callback',
      receipt: {
        claimKind: 'measured',
        standing: "Quoted directly from FIELD's own archived brief on that team's prior game.",
        method: { name: 'team prior brief callback', version: 1, needs: 1 },
        sample: 1,
        window: tcb.date,
        facts: [{ statement: `Archived ${tcb.briefType} for ${tcb.team} v ${tcb.opponent} (${tcb.date}): "${tcb.excerpt}"`, sources: [sourceRef('D1 briefs', 'brief_text', tcb.fetchedAt)] }],
        alternatives: [],
        asOf: tcb.fetchedAt,
        limits: ["Reflects FIELD's stored brief from that team's previous archived match."],
      },
    });
  }

  // At most ONE secondary beat (never a stat ledger)
  if (rawClauses.length < 3) {
    if (process.status === 'found' && (brokenThread || delivery.status === 'found')) {
      pushAnalysis(process, 'evidence');
    } else if (rematch.status === 'found' && (brokenThread || delivery.upset)) {
      pushAnalysis(rematch, 'evidence');
    } else if (outlier.status === 'found' && (brokenThread || delivery.upset || rematchFlipped)) {
      pushAnalysis(outlier, 'evidence');
    } else if (confirmedThread && !brokenThread) {
      pushThread(confirmedThread, 'beat_thread');
    }
  }

  const budgeted = enforceNumeralBudget(rawClauses, NUMERAL_BUDGET_DEFAULT);
  const briefText = budgeted.clauses.map((c) => c.text).join(' ');

  return {
    schema: 'field.gio.journalism.v1',
    gameId: String(game.id ?? ''),
    espnEventId: game.espn_event_id ? String(game.espn_event_id) : null,
    sport: norm(game.sport),
    league,
    date: String(game.date ?? '').slice(0, 10),
    home: game.home,
    away: game.away,
    score: {
      home: finite(game.home_score ?? game.homeScore),
      away: finite(game.away_score ?? game.awayScore),
    },
    storyShape,
    archiveWindow: {
      games: Math.max(1, sameSportPeers.length),
      from: bounds.from,
      to: bounds.to,
      label: `${Math.max(1, sameSportPeers.length)} archived ${league} games (${bounds.label})`,
    },
    brief: {
      text: briefText,
      numeralCount: budgeted.numeralCount,
      numeralBudget: budgeted.numeralBudget,
      perClauseNumeralOk: perClauseNumeralOk(budgeted.clauses),
      clauses: budgeted.clauses,
    },
    beatNotebook: threads,
    callback,
    teamCallbacks,
    actorMemory,
    analyses: { outlier, rematch, delivery, process },
    provenance: {
      assembledAt,
      sources: {
        archive: sameSportPeers.length > 0 ? 'ok' : 'empty',
        briefs: (callback || teamCallbacks.length > 0) ? 'ok' : 'empty',
        r2: (process.status === 'found' || actorMemory.length > 0 || r2Threads.length > 0) ? 'ok' : 'empty',
      },
    },
  };
}

// The one instruction line between the numeral budget and the claims. Owner, 2026-12-29, after "through the archive" was copied word for word from a clause into
// a stored brief (outbox/gio-editorial-real-backfill-2026-12-29.md): "left, yet, mixed in more gracefully". The clause wording is the pass-2 author's and is NOT
// changed; this asks the writer to weave the angles in rather than quote them, and to keep FIELD's own vocabulary (the archive, the beat threads, the callbacks)
// out of what a reader sees. It says "line", not "clause": a beat-thread sentence was copied too. It tells the writer to PARAPHRASE a prior brief and not to repeat
// its score, because the quality chain's 2d-score layer (src/journalism-quality.js) retries a pair that reads as a claim about the current game's final score and is
// not that score (since 2026-12-29: a pair beside a result word, up to three digits a side; before that, any one- or two-digit N-N), and a quoted prior brief carries
// one. The instruction stays: the narrower rule still flags a prior final written as "beat X 93-91". Held by scripts/check-gio-editorial-wiring.mjs row W8, size included: the editorial block's budget is 240 tokens and the assembler skips a block
// over 360, and the largest of 2,219 real packets was 350 with this line in.
const EDITORIAL_VOICE_LINE = 'Voice: weave these angles in your own words, keeping each claim\'s meaning. Never copy a line word for word or say "the archive", "beat thread" or "callback"; paraphrase a prior brief and never repeat its score.';

// Words that carry a drama figure or a watch recommendation. Dropping the drama-derived claims is not enough: a quoted older brief
// is free text and can say "drama at 89/100" itself, so every free-text line of the block is read before it is sent.
const UNSAFE_FOR_WRITER = /drama|\/\s?100\b|\bout of 100\b|watch[- ](?:value|score)|must[- ]watch|can['’]?t[- ]miss/i;
const safeWords = (t) => !UNSAFE_FOR_WRITER.test(String(t ?? ''));

/**
 * Format a `field.gio.journalism.v1` record as a tight, anti-stat-soup prompt block for FIELD's journalism writer.
 * ADR-002 PROHIBITED #3 guard: strips any clause derived from archived `drama_peak`, and any claim, quoted brief, beat
 * thread or player note whose words carry a drama figure, so none enters an LLM prompt or leaks into user-facing prose.
 */
export function formatEditorialPromptPacket(doc) {
  if (!doc || doc.schema !== 'field.gio.journalism.v1') return '';
  const isDramaClause = (c) => {
    const facts = Array.isArray(c?.receipt?.facts) ? c.receipt.facts : [];
    return facts.some((f) => /drama\s+peak|drama\s+traces|drama\s+median/i.test(String(f?.statement ?? '')));
  };
  const safeClauses = (doc.brief?.clauses || []).filter((c) => !isDramaClause(c) && safeWords(c.text));
  const callback = doc.callback && safeWords(doc.callback.excerpt) ? doc.callback : null;
  const teamCallback = (doc.teamCallbacks || []).find((t) => safeWords(t.excerpt));
  const threads = (doc.beatNotebook || []).filter((t) => safeWords(t.summary));
  const notes = (doc.actorMemory || []).filter((a) => safeWords(a.text));

  const lines = [
    `[GIO ARCHIVE EDITORIAL BRIEF — ${doc.home} vs ${doc.away} (${doc.date})]`,
    `Story shape: ${doc.storyShape.label}`,
    `Archive window: ${doc.archiveWindow.label}`,
    `Numeral budget: at most ${doc.brief.numeralBudget} numerals across the paragraph (<= 1 per sentence).`,
  ];
  // "Weave these angles" means nothing when there are none (16% of 2,219 real packets are the four header lines and nothing else), so the line is only there
  // when a clause, a callback, a beat thread or a player note is.
  const hasAngles = safeClauses.length > 0 || Boolean(callback || teamCallback) || threads.length > 0 || notes.length > 0;
  if (hasAngles) lines.push(EDITORIAL_VOICE_LINE);
  if (safeClauses.length) {
    lines.push('Approved claims (use only these angles; do not recite a stat ledger):');
    for (const c of safeClauses) {
      lines.push(`- [${c.role} | ${c.receipt.claimKind}] ${c.text}`);
    }
  }
  if (callback) {
    lines.push(`Prior FIELD brief callback (${callback.date}): "${callback.excerpt}"`);
  } else if (teamCallback) {
    lines.push(`Prior FIELD brief callback (${teamCallback.team} v ${teamCallback.opponent}, ${teamCallback.date}): "${teamCallback.excerpt}"`);
  }
  if (threads.length) {
    lines.push('Active team beat threads:');
    for (const t of threads) {
      lines.push(`- ${t.team} (${t.topic}, ${t.verdict}, n=${t.sample}): ${t.summary}`);
    }
  }
  if (notes.length) {
    lines.push('Archived player notes:');
    for (const a of notes) {
      lines.push(`- ${a.playerName} (${a.team}, ${a.window}): ${a.text}`);
    }
  }
  // The closing line marks where the block ends: the figure check (journalism-quality.js, 2d) leaves everything between the two out.
  lines.push('[END GIO ARCHIVE EDITORIAL BRIEF]');
  return lines.join('\n');
}

// ── 3. HTTP route handler: GET /v2/gio/journalism ────────────────────────────

export async function handleV2GioJournalismRoute({ url, env, corsHeaders = {}, forWriter = false }) {
  const sportParam = url.searchParams.get('sport');
  const date = url.searchParams.get('date');
  const event = url.searchParams.get('event');

  if (!sportParam || !date || !event) {
    return new Response(
      JSON.stringify({ ok: false, error: 'missing required query params: sport, date, event' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
  if (!env?.ARCHIVE_DB) {
    return new Response(
      JSON.stringify({ ok: false, error: 'archive database unavailable' }),
      { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  const sport = sportParam.toLowerCase();
  const assembledAt = new Date().toISOString();

  try {
    const game = await env.ARCHIVE_DB.prepare(
      `SELECT id, sport, league, date, home, away, home_score, away_score, drama_peak, opening_odds, espn_event_id, bsd_event_id, finalized_at, went_to_ot
       FROM regular_season_games
       WHERE (espn_event_id = ? OR id = ?) AND date = ?
       LIMIT 1`
    )
      .bind(String(event), String(event), String(date))
      .first();

    if (!game) {
      return new Response(
        JSON.stringify({ ok: false, error: 'game not found in archive', sport, date, event }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // ADR-002 amnesty zone: the clauses below state archived drama numbers, which are
    // permitted only once the game is over. A row without finalized_at is not known to be
    // over, so it fails closed here, whatever scores it already carries.
    if (!game.finalized_at) {
      return new Response(
        JSON.stringify({ ok: false, error: 'game not finalized in the archive', sport, date, event }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const peerRes = await env.ARCHIVE_DB.prepare(
      `SELECT id, sport, league, date, home, away, home_score, away_score, drama_peak, opening_odds, espn_event_id, bsd_event_id, finalized_at
       FROM regular_season_games
       WHERE lower(sport) = ? AND home_score IS NOT NULL AND away_score IS NOT NULL
       ORDER BY date DESC
       LIMIT 250`
    )
      .bind(norm(game.sport || sport))
      .all();

    const peers = Array.isArray(peerRes?.results) ? peerRes.results : [];

    // Fetch prior FIELD briefs for earlier meetings between these two sides AND each team's most recent prior game.
    const priorMeetingIds = peers
      .filter((p) => String(p.id) !== String(game.id) && String(p.date ?? '') < String(game.date ?? '') && sameMatchup(game, p))
      .flatMap((p) => [p.id, p.espn_event_id].filter(Boolean).map(String));

    const recentTeamPriorIds = [game.home, game.away].flatMap((teamName) => {
      const tNorm = norm(teamName);
      const latestTeamGame = peers
        .filter((p) =>
          String(p.id) !== String(game.id)
          && String(p.date ?? '') < String(game.date ?? '')
          && !sameMatchup(game, p)
          && (norm(p.home) === tNorm || norm(p.away) === tNorm)
        )
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
      return latestTeamGame ? [latestTeamGame.id, latestTeamGame.espn_event_id].filter(Boolean).map(String) : [];
    });

    const briefLookupIds = [...new Set([...priorMeetingIds, ...recentTeamPriorIds])].slice(0, 12);

    let priorBriefs = [];
    if (briefLookupIds.length > 0) {
      const placeholders = briefLookupIds.map(() => '?').join(',');
      const briefRes = await env.ARCHIVE_DB.prepare(
        `SELECT game_id, date, brief_type, brief_text, created_at, updated_at
         FROM briefs
         WHERE game_id IN (${placeholders}) AND brief_text IS NOT NULL
           AND brief_type NOT IN (${CALLBACK_SKIPPED_BRIEF_TYPES.map(() => '?').join(',')})
           ${forWriter ? "AND COALESCE(source, '') <> 'client'" : ''}
         ORDER BY created_at DESC
         LIMIT 12`
      )
        .bind(...briefLookupIds, ...CALLBACK_SKIPPED_BRIEF_TYPES)
        .all();
      priorBriefs = Array.isArray(briefRes?.results) ? briefRes.results : [];
    }

    const r2Enrichment = env.FIELD_DATA && game.bsd_event_id
      ? await loadSoccerR2Enrichment({ db: env.ARCHIVE_DB, bucket: env.FIELD_DATA, game, peers, assembledAt })
      : null;

    const payload = assembleGioJournalism({ game, peers, priorBriefs, r2Enrichment, assembledAt });
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=300',
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: 'archive journalism read failed', detail: String(err?.message || err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
}
