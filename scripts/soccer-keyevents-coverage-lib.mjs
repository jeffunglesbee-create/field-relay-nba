// docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md TASK 1.
//
// The pure half of the keyEvents coverage probe: no network, no filesystem. The backfill's source TEXT is a
// parameter, so the self-test (scripts/check-soccer-keyevents-coverage.mjs) can hand this module a mutated copy of
// itself and a doctored backfill and watch the answers change.
//
// WHAT IT MEASURES. For ONE ESPN soccer summary and the final score the archive stored for that game: what the
// CURRENT scripts/drama-backfill.mjs would reconstruct, and whether that reconstructed final agrees with the
// stored one. It does not re-implement the reader. It slices fetchSoccerHistoricalStates, dramaScoreLive and
// computeDramaRetroactive out of the backfill's own text and runs them, with a stand-in `fetch` that answers the
// summary it was handed. Is this the source or a copy of the source? The source: when the backfill's reader
// changes, this measures the changed reader.
//
// WHY IT EXISTS (read from the code, 2026-12-11): fetchSoccerHistoricalStates returns a states array that ALWAYS
// holds the opening 0-0 state, so a 200 answer with no goal key events is not "no states" (the loop's
// `[no-states] -> 0` branch needs an EMPTY array) — it is a 90-minute 0-0 series, which dramaScoreLive scores 70.
// Nothing in the loop compares the reconstructed final with the game's own home_score/away_score. This module is
// that comparison, measured before anything is changed.

class EspnStatusError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function occurrences(src, needle) {
  let n = 0;
  for (let i = src.indexOf(needle); i !== -1; i = src.indexOf(needle, i + needle.length)) n++;
  return n;
}

/** The text from `from` up to (not including) `to`. Both anchors must be present exactly once, in that order. */
export function sliceBetween(src, from, to) {
  const a = occurrences(src, from);
  const b = occurrences(src, to);
  if (a !== 1) throw new Error(`anchor must occur exactly once, found ${a}: ${JSON.stringify(from)}`);
  if (b !== 1) throw new Error(`anchor must occur exactly once, found ${b}: ${JSON.stringify(to)}`);
  const i = src.indexOf(from);
  const j = src.indexOf(to);
  if (j <= i) throw new Error(`anchors are out of order: ${JSON.stringify(from)} must precede ${JSON.stringify(to)}`);
  return src.slice(i, j);
}

const SLICES = [
  ['function dramaScoreLive', 'async function fetchMLBHistoricalStates'],
  ['async function fetchSoccerHistoricalStates', '// === Sport classification ==='],
  ['function classifySport', '// === FIFA rankings (in-memory cache) ==='],
];

/** The backfill's own soccer reader, scorer and classifier, evaluated, reading `summary` instead of the network. */
export function loadBackfill(backfillSrc, summary) {
  const code = SLICES.map(([from, to]) => sliceBetween(backfillSrc, from, to)).join('\n') +
    '\nreturn { computeDramaRetroactive, fetchSoccerHistoricalStates, classifySport, soccerLeagueSlug };';
  const standIn = async () => ({ ok: true, status: 200, json: async () => summary });
  return new Function('RELAY', 'fetch', 'EspnStatusError', 'servedBy', code)('relay://stand-in', standIn, EspnStatusError, () => 'stand-in');
}

/** One distinct (type.text | abbreviation) pair in keyEvents, and whether the backfill's reader counts it as a goal. */
function eventKinds(summary) {
  const ke = Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const kinds = new Map();
  for (const e of ke) {
    const key = `${e?.type?.text ?? ''}|${e?.type?.abbreviation ?? ''}`;
    kinds.set(key, (kinds.get(key) || 0) + 1);
  }
  return [...kinds.entries()].map(([key, n]) => ({ key, n }));
}

async function finalOf(backfillSrc, summary) {
  const lib = loadBackfill(backfillSrc, summary);
  const states = await lib.fetchSoccerHistoricalStates('event', 'slug');
  const last = states[states.length - 1];
  return { states, home: last.homeScore, away: last.awayScore, lib };
}

/**
 * @param {string} backfillSrc  the text of scripts/drama-backfill.mjs
 * @param {object} summary      an ESPN soccer summary body
 * @param {{home:number, away:number}} stored  the archive's home_score / away_score for the game
 */
export async function measure(backfillSrc, summary, stored) {
  const { states, home, away, lib } = await finalOf(backfillSrc, summary);
  const arc = lib.computeDramaRetroactive(states, 'soccer', null, null);
  const ke = Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const scoringPlay = ke.filter((e) => e && e.scoringPlay === true).length;

  const kinds = [];
  for (const k of eventKinds(summary)) {
    const only = { ...summary, keyEvents: ke.filter((e) => `${e?.type?.text ?? ''}|${e?.type?.abbreviation ?? ''}` === k.key) };
    const r = await finalOf(backfillSrc, only);
    kinds.push({ ...k, countedByReader: r.home + r.away > 0 });
  }

  const storedTotal = stored.home + stored.away;
  const recTotal = home + away;
  let agreement;
  if (home === stored.home && away === stored.away) agreement = 'agree';
  else if (recTotal === 0 && storedTotal > 0) agreement = 'empty_series_false_zero';
  else if (recTotal === storedTotal) agreement = 'same_total_other_split';
  else if (recTotal < storedTotal) agreement = 'short';
  else agreement = 'long';

  return {
    agreement,
    reconstructed: { home, away },
    stored: { home: stored.home, away: stored.away },
    keyEvents: ke.length,
    scoringPlay,
    scoringPlayMatchesStoredTotal: scoringPlay === storedTotal,
    kinds,
    // the peak the backfill would write if it ran the classifier-fixed path; no FIFA rank bonus (the probe does not
    // ask /fifa-rankings, which has no rank for a club side to give)
    peakWithoutRankBonus: arc.peak,
    arc: arc.arc,
  };
}

// docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md TASK 1b. The question measure() cannot answer: was a
// STORED arc computed from the tally a reader reconstructs? That needs the stored arc, the reader (current and as it
// was before the goal-tally fix), and the ranks the backfill would ask for. Pure like the rest of this module: the
// ranks arrive as numbers, and the one function that fetches them is evaluated from the backfill's own text.

/** A stored drama_arc as D1 holds it (JSON text) -> an array of numbers, or null for a stored NULL / 'null'. Anything else throws. */
export function parseStoredArc(text) {
  if (text === null || text === undefined || text === 'null') return null;
  const arc = typeof text === 'string' ? JSON.parse(text) : text;
  if (arc === null) return null;
  if (!Array.isArray(arc) || arc.length === 0 || !arc.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw new Error(`stored arc is not an array of numbers: ${JSON.stringify(text).slice(0, 120)}`);
  }
  return arc;
}

/** Same length and the same number at every position. */
export function sameArc(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The first position at which two arcs differ (the shorter one's length when one is a prefix), or null when they are the same. */
export function firstDifference(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return null;
}

/**
 * The arc `backfillSrc`'s reader would store for this summary, with these ranks, and whether it equals `storedArc`.
 * @param {string} backfillSrc  the text of a scripts/drama-backfill.mjs (the current one, or the one before the fix)
 * @param {object} summary      an ESPN soccer summary body
 * @param {number[]|null} storedArc  from parseStoredArc
 * @param {{home:(number|null), away:(number|null)}} ranks  what getFifaRanking answered for each side
 */
export async function compareStoredArc(backfillSrc, summary, storedArc, ranks) {
  const { states, lib } = await finalOf(backfillSrc, summary);
  const r = lib.computeDramaRetroactive(states, 'soccer', ranks.home, ranks.away);
  const equal = sameArc(r.arc, storedArc);
  return { equal, peak: r.peak, arc: r.arc, firstDiff: equal || !storedArc ? null : firstDifference(r.arc, storedArc) };
}

const RANK_SLICE = ['// === FIFA rankings (in-memory cache) ===', '// === Relay write — exact ID, no fuzzy match ==='];

/** getFifaRanking, evaluated from the backfill's own text, asking `fetchImpl` at `relay` (the real fetch, on a runner). */
export function loadRankReader(backfillSrc, relay, fetchImpl) {
  const code = sliceBetween(backfillSrc, RANK_SLICE[0], RANK_SLICE[1]) + '\nreturn { getFifaRanking };';
  return new Function('RELAY', 'fetch', code)(relay, fetchImpl);
}

const AGREEMENTS = ['agree', 'empty_series_false_zero', 'same_total_other_split', 'short', 'long'];

/**
 * rows: [{arm, sport, ok:true, ...measure()} | {arm, sport, ok:false, error}]
 * Returns per arm: how many rows, how many were read, and the agreement counts, overall and by sport.
 */
export function summarize(rows) {
  const out = {};
  for (const r of rows) {
    const arm = (out[r.arm] ??= { rows: 0, read: 0, readFailed: 0, byAgreement: {}, bySport: {}, unmatchedKinds: {} });
    const sp = (arm.bySport[r.sport] ??= { rows: 0, read: 0, readFailed: 0, byAgreement: {} });
    arm.rows++;
    sp.rows++;
    if (!r.ok) {
      arm.readFailed++;
      sp.readFailed++;
      continue;
    }
    arm.read++;
    sp.read++;
    arm.byAgreement[r.agreement] = (arm.byAgreement[r.agreement] || 0) + 1;
    sp.byAgreement[r.agreement] = (sp.byAgreement[r.agreement] || 0) + 1;
    if (r.agreement !== 'agree') {
      for (const k of r.kinds) {
        if (!k.countedByReader) arm.unmatchedKinds[k.key] = (arm.unmatchedKinds[k.key] || 0) + k.n;
      }
    }
  }
  for (const arm of Object.values(out)) for (const a of AGREEMENTS) arm.byAgreement[a] ??= 0;
  return out;
}
