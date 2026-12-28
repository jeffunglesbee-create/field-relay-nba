// The rules of scripts/backfill-bsd-lineups.mjs, pure, so each can be checked (scripts/check-backfill-bsd-lineups.mjs) and broken on purpose
// (scripts/mutate-backfill-bsd-lineups.mjs, Rule 90). docs/CC-CMD-2026-12-27-bsd-lineups-capture.md, "Alternatives" B, chosen by the owner 2026-12-28:
// "the runner first and the hourly finalize cron as an ongoing item".
//
// WHICH MATCHES. A match is one `bsd/<prefix>/<id>/incidents.json` key in R2. It is asked for its lineup when it has no `bsd/<prefix>/<id>/lineups.json`,
// its incidents.json was last written at least SETTLE_MS ago (src/bsd-finalize.js SETTLE_MS: the last capture is about the 90th minute, an hour on the match is over),
// and it has not been refused MAX_TRIES times. Oldest first (by the incidents.json write time, which the hourly finalize pass moves for a match it rewrites): BSD's
// retention of a finished match's lineup is not known past 237 days (outbox/bsd-lineups-retention-probe-2026-12-28.out), so the matches that could vanish first are asked first.
//
// THE LEDGER is a count, not a verdict. Every answer that was not an accepted sheet adds one try to that match (the cron lane's MAX_TRIES, src/bsd-finalize.js), a match is
// given up at MAX_TRIES and never before, and the reason of the last try is kept. The first version of this file ledgered a 404, a 408, a 'predicted' sheet or a 200 with an
// HTML body for ever on the first answer; the adversarial review of 2026-12-28 (workflow wf_a6fef775-08b, findings B1, W2, W4, P2, P3) showed a bad hour of BSD answers
// could refuse all 1,774 matches, print COMPLETE and exit 0.
//
// WHAT IS WRITTEN. BSD's body verbatim, and only when BSD says `confirmed`, the body is about the asked event and both sides name starters (CC-CMD rule 4, Rule 99).

export const SETTLE_MS = 60 * 60 * 1000;
/** A match is given up after this many runs in which BSD did not give an accepted sheet (src/bsd-finalize.js MAX_TRIES is 8 hourly passes; a daily runner needs fewer). */
export const MAX_TRIES = 3;
/** Whole-run guards, in answers. A BSD that is down answers 5 in a row with a failure; a BSD whose route or token moved answers many in a row with a refusal. wc26 is 49 matches. */
export const TRANSIENT_STREAK = 5;
export const REFUSED_STREAK = 50;
/** Starters a confirmed soccer sheet carries a side: 28 of 28 oldest/middle matches, 3 of 3 wc26 and every fixture in this repo read 11 (outbox/bsd-lineups-retention-probe-2026-12-28.out). */
export const MIN_STARTERS = 11;
const KEY = /^bsd\/([a-z0-9]+)\/([0-9]+)\/incidents\.json$/;

/** `bsd/<prefix>/<id>/incidents.json` -> { prefix, id }; any other key, null. */
export function idOfKey(key) {
  if (typeof key !== 'string') return null;
  const m = KEY.exec(key);
  return m ? { prefix: m[1], id: m[2] } : null;
}

export const lineupsKey = (prefix, id) => `bsd/${prefix}/${id}/lineups.json`;

/**
 * The matches to ask about, oldest first, and where every other match went. The counts partition the incidents.json keys: each is in exactly one of
 * haveLineups, refused (given up: tries >= maxTries), tooFresh, todo.
 * @param {{key:string, size?:number, uploaded:string|number|Date}[]} listing every key under bsd/
 * @param {{now:number, ledger?:Record<string,{reason:string, tries:number}>, settleMs?:number, maxTries?:number}} opts
 */
export function todoFrom(listing, { now, ledger = {}, settleMs = SETTLE_MS, maxTries = MAX_TRIES }) {
  const held = new Set(listing.map((o) => o.key));
  const counts = { incidents: 0, haveLineups: 0, refused: 0, tooFresh: 0, todo: 0 };
  const todo = [];
  for (const o of listing) {
    const k = idOfKey(o.key);
    if (!k) continue;
    counts.incidents++;
    if (held.has(lineupsKey(k.prefix, k.id))) { counts.haveLineups++; continue; }
    const e = ledger[`${k.prefix}/${k.id}`];
    if (e && e.tries >= maxTries) { counts.refused++; continue; }
    const at = new Date(o.uploaded).getTime();
    if (!Number.isFinite(at) || now - at < settleMs) { counts.tooFresh++; continue; }
    counts.todo++;
    todo.push({ key: o.key, prefix: k.prefix, id: k.id, uploaded: at });
  }
  todo.sort((a, b) => a.uploaded - b.uploaded || (a.key < b.key ? -1 : 1));
  return { todo, counts };
}

/**
 * Whether BSD's answer is a lineup to keep. ok:true carries the starters per side; ok:false carries the reason, which the ledger records. A side needs MIN_STARTERS
 * objects: a sheet with fewer is partial, and a store of facts about players does not keep a partial sheet as if it were whole (it is refused, counted, and shows in the report).
 * @param {unknown} body parsed JSON, or undefined when the text did not parse
 * @param {string} id the BSD event id that was asked
 */
export function acceptLineups(body, id) {
  if (body === undefined || body === null || typeof body !== 'object' || Array.isArray(body)) return { ok: false, reason: 'not_json_object' };
  if (body.lineup_status !== 'confirmed') return { ok: false, reason: `not_confirmed:${body.lineup_status === undefined || body.lineup_status === null || body.lineup_status === '' ? 'status-absent' : body.lineup_status}` };
  if (String(body.event_id) !== String(id)) return { ok: false, reason: 'event_mismatch' };
  const starters = [];
  for (const side of ['home', 'away']) {
    const players = body.lineups && body.lineups[side] && body.lineups[side].players;
    if (!Array.isArray(players) || players.length === 0) return { ok: false, reason: `side_empty:${side}` };
    if (!players.every((p) => p !== null && typeof p === 'object' && !Array.isArray(p))) return { ok: false, reason: `side_malformed:${side}` };
    if (players.length < MIN_STARTERS) return { ok: false, reason: `thin:${side}:${players.length}` };
    starters.push(players.length);
  }
  return { ok: true, starters };
}

/**
 * What BSD's HTTP status means for the run: `ok` read it; `stop` the allowance or the credential is the problem, so the run ends and asks nothing more;
 * `terminal` BSD answered with a client error about this match (a try is counted, REFUSED_STREAK of them in a row end the run); `transient` BSD did not answer
 * properly (a server error, a timeout; a try is counted unless it was part of an outage, TRANSIENT_STREAK in a row, which the runner checks with a control).
 */
export function classifyStatus(status) {
  if (status === 200) return 'ok';
  if ([401, 402, 403, 429].includes(status)) return 'stop';
  if (status >= 400 && status < 500) return 'terminal';
  return 'transient';
}

/** Written objects against a listing taken afterwards: every key must be there, at the size that was sent. */
export function verifyWritten(written, listing) {
  const size = new Map(listing.map((o) => [o.key, o.size]));
  const missing = [], sizeDiffers = [];
  for (const w of written) {
    if (!size.has(w.key)) missing.push(w.key);
    else if (size.get(w.key) !== w.bytes) sizeDiffers.push(w.key);
  }
  return { checked: written.length, missing, sizeDiffers };
}

/** The response headers that could say how much of the allowance is left (BSD sent none on 2026-10-29). */
export function rateHeaders(headers) {
  const out = {};
  for (const [k, v] of headers) if (/ratelimit|retry-after|x-rate/i.test(k)) out[k.toLowerCase()] = v;
  return out;
}

/**
 * BSD's answers counted by HTTP status: {"200": 899, "502": 1}. It is the denominator of tallyRate, so a header seen on 1 answer reads as 1 of N. Pure: a new object.
 */
export function tallyStatus(counts, status) {
  const k = String(status);
  const had = Object.hasOwn(counts, k) && Number.isInteger(counts[k]) ? counts[k] : 0;
  return { ...counts, [k]: had + 1 };
}

/**
 * The rate-limit-class headers by the status that carried them: {"502": {"retry-after": {count: 1, first: "60", last: "60"}}}. A merge of names alone (run 52383926860,
 * 2026-12-28) said that retry-after was seen once and not on which answer. `first` and `last` are the first and last value, so a counting-down header shows its trend in two
 * values and the report stays small. Pure: with no such header on the answer it returns `tally` itself (same object), otherwise a new one.
 */
export function tallyRate(tally, status, headers) {
  const rl = rateHeaders(headers);
  const names = Object.keys(rl);
  if (names.length === 0) return tally;
  const s = String(status);
  const inner = { ...(Object.hasOwn(tally, s) ? tally[s] : {}) };
  for (const n of names) {
    const v = String(rl[n]).slice(0, 120);
    inner[n] = Object.hasOwn(inner, n) ? { count: inner[n].count + 1, first: inner[n].first, last: v } : { count: 1, first: v, last: v };
  }
  return { ...tally, [s]: inner };
}

export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

/** One more try for a match: {reason, tries, first, last}. `prev` is its ledger entry or undefined. */
export function addTry(prev, reason, at) {
  return { reason, tries: (prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 1, first: prev && prev.first ? prev.first : at, last: at };
}

/**
 * Whether the backlog is drained: the run was clean (no stop, no fatal error), what it wrote verified, the listing was not empty, and no settled match is left to ask.
 * Matches inside their settle hour (`tooFresh`) are NOT required to be zero: the hourly finalize pass rewrites ten incidents.json an hour, so one is almost always in its hour;
 * the schedule keeps running and takes them when they settle.
 * @param {{stoppedBecause:string|null, fatal:boolean, verified:{missing:string[], sizeDiffers:string[]}, left:{haveLineups:number, todo:number}}} r
 */
export function isComplete(r) {
  if (r.stoppedBecause || r.fatal) return false;
  if (r.verified.missing.length || r.verified.sizeDiffers.length) return false;
  return r.left.haveLineups > 0 && r.left.todo === 0;   // no lineups.json at all (an empty listing, or every match given up) is a broken route or token, not a drained backlog
}

/** The reasons of the matches given up, counted: what the marker says and the report. */
export function givenUpByReason(ledger, maxTries = MAX_TRIES) {
  const out = {};
  for (const e of Object.values(ledger)) if (e && e.tries >= maxTries) out[e.reason] = (out[e.reason] || 0) + 1;
  return out;
}
