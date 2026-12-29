// The pure rules of the BSD lineups capture, ONE source for the Worker (src/bsd-finalize.js captureLineups, the hourly lane) and for the runner
// (scripts/backfill-bsd-lineups.mjs through scripts/bsd-lineups-backfill-lib.mjs, which re-exports them). They live under src/ so that a change to a rule
// redeploys the Worker; in scripts/ it would reach the runner and leave the Worker on the old rule (docs/CC-CMD-2026-12-27-bsd-lineups-capture.md, item 10 of the
// owner's order of 2026-12-28, "the runner first and the hourly finalize cron as an ongoing item"). Each rule is checked by scripts/check-backfill-bsd-lineups.mjs and
// broken on purpose by scripts/mutate-backfill-bsd-lineups.mjs (Rule 90); the lane's own cases are in scripts/check-bsd-finalize.mjs.
//
// WHICH MATCHES. A match is one `bsd/<prefix>/<id>/incidents.json` key in R2. It is asked for its lineup when it has no `bsd/<prefix>/<id>/lineups.json`, its
// incidents.json was last written at least SETTLE_MS ago (src/bsd-finalize.js SETTLE_MS: the last capture is about the 90th minute, an hour on the match is over), and
// it has not been refused MAX_TRIES times. Oldest first. WHAT IS WRITTEN: BSD's body verbatim, and only when BSD says `confirmed`, the body is about the asked event
// and both sides name at least MIN_STARTERS starters.

export const SETTLE_MS = 60 * 60 * 1000;
/** A match is given up after this many runs in which BSD did not give an accepted sheet (src/bsd-finalize.js MAX_TRIES is 8 hourly passes; a daily runner needs fewer). */
export const MAX_TRIES = 3;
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

/** One more try for a match: {reason, tries, first, last}. `prev` is its ledger entry or undefined. */
export function addTry(prev, reason, at) {
  return { reason, tries: (prev && Number.isInteger(prev.tries) ? prev.tries : 0) + 1, first: prev && prev.first ? prev.first : at, last: at };
}
