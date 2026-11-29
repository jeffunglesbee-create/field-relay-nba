// Pure helpers for cheap, batched pre-game briefs covering every game, plus a $0
// write-time validation gate. No network, no env: the cron writer in index.js owns I/O.
import { isSoccerLeague } from './game-line.js';

export const PRE_GAME_BATCH_SIZE = 12;

/** Split games into chunks of at most `size`. */
export function chunk(items, size = PRE_GAME_BATCH_SIZE) {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** One prompt for one sport's games; the model answers a JSON array of {id, brief}. */
export function buildPreGameBatchPrompt(label, games, styleText = '') {
  const lines = games.map(g =>
    `ID ${g.id}: ${g.away} ${isSoccerLeague(label) ? 'v' : '@'} ${g.home}. Broadcast: ${g.broadcast}. Game data: ${g.gameLine}`);
  return [
    `Write a FIELD pre-game brief (2 sentences, 35-55 words each) for every ${label} game below.`,
    'Lead with the single most interesting matchup fact from that game\'s own data. Factual context only. No predictions.',
    'Write only from the data given for each game. No invented stats, scores, or injuries. Never mention another game.',
    styleText,
    'Answer with ONLY a JSON array, no markdown fence: [{"id":"<ID>","brief":"<text>"}, ...] with exactly one entry per ID.',
    '',
    ...lines,
  ].filter(s => s !== undefined).join('\n');
}

/** Parse the model's answer into Map(id -> brief). Tolerates a code fence; anything else yields an empty map. */
export function parsePreGameBatch(text) {
  const out = new Map();
  if (typeof text !== 'string') return out;
  const body = text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '').trim();
  let arr;
  try { arr = JSON.parse(body); } catch { return out; }
  if (!Array.isArray(arr)) return out;
  for (const it of arr) {
    if (it && typeof it.id !== 'undefined' && typeof it.brief === 'string') out.set(String(it.id), it.brief.trim());
  }
  return out;
}

const NON_SOCCER_ONLY_BAD = /\b(touchdown|quarterback|three-pointer|home run|power play|free throw|strikeout)\b/i;
const SOCCER_ONLY_BAD = /\b(offside|penalty kick|clean sheet|stoppage time)\b/i;
const PREDICTION = /\b(will (win|beat|cover)|predict(s|ion|ed)?|should win|expect(ed)? to win|lock)\b/i;

/**
 * $0 gate. Returns {ok:true} or {ok:false, reason}. A brief that fails is NOT written:
 * a missing brief is honest, a wrong one is not.
 */
export function validatePreGameBrief(text, { label, home, away, gameLine, banned = [] }) {
  if (typeof text !== 'string') return { ok: false, reason: 'not text' };
  const t = text.trim();
  if (t.length < 30) return { ok: false, reason: 'too short' };
  if (t.length > 700) return { ok: false, reason: 'too long' };
  const lower = t.toLowerCase();
  const mentions = [home, away].filter(Boolean).some(n => lower.includes(String(n).toLowerCase()));
  if (!mentions) return { ok: false, reason: 'names neither team' };
  for (const b of banned) if (lower.includes(String(b).toLowerCase())) return { ok: false, reason: `banned phrase: ${b}` };
  if (PREDICTION.test(t)) return { ok: false, reason: 'prediction' };
  const soccer = isSoccerLeague(label);
  if (soccer ? NON_SOCCER_ONLY_BAD.test(t) : SOCCER_ONLY_BAD.test(t))
    return { ok: false, reason: 'cross-sport vocabulary' };
  // Every "N-N" token (a record or scoreline) must exist in the game data it was written from.
  const data = String(gameLine || '');
  for (const m of t.match(/\b\d{1,3}\s*[-–]\s*\d{1,3}(?:\s*[-–]\s*\d{1,3})?\b/g) || []) {
    const tok = m.replace(/\s+/g, '').replace(/–/g, '-');
    // Whole-token match: "3-0" must not be satisfied by the tail of "11-3-0".
    const present = new RegExp(`(^|[^\\d-])${tok.replace(/-/g, '[-–]')}(?![\\d]|-\\d)`).test(data);
    if (!present) return { ok: false, reason: `figure not in data: ${m}` };
  }
  return { ok: true };
}
