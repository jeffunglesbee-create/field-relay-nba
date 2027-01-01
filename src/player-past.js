// A past season's matches: the rules, and the fill's flow for one match. Player plan step 4 (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md):
// "Store last season the same way. ... Finality comes from the match status; the old match checked has no full-time mark. Write down which statuses count as
// finished before the fill starts. It stops and logs like step 3." Owner, 2027-01-01: "A2, a misunderstanding of 'do not start plan' the prerequisites were
// satisfied and this should never have been held."
// No network, no clock, no store here: every function is handed what it judges (the convention of src/player-rows.js). Checked by scripts/check-player-rows.mjs,
// and broken on purpose there (Rule 90). This file adds to step 3 and changes none of its rules: a match of this season is still src/player-rows.js alone.
//
// WHAT A PAST MATCH IS
//   A match of the competition's past season that the store (bsd/) does not hold, so no finishing pass ever marks it. The fill
//   (scripts/backfill-bsd-past-season.mjs, a runner) asks the provider for the season's list, and for each event the provider calls FINISHED it asks four things
//   and stores the answers byte for byte under PAST_PREFIX: bsd-players/past/<competition>/<event id>/event.json, player-stats.json, stats.json and
//   incidents.json. A folder with all four is a past match. That prefix is outside bsd/, so GET /bsd/r2/read does not serve it and no reader of the bsd/ listing
//   sees it. A folder whose match the store also holds is not a past match: the store's copy, with the finishing pass's mark, is the one read.
//   The team sheet is not asked for. Rule 6 of the definition (owner, 2026-12-31: "store last season's start as unknown") makes a past match's start unknown
//   whatever a sheet carries, and the definition reads a sheet for nothing else.
//
// WHICH STATUSES COUNT AS FINISHED (written down before the fill, as the plan asks)
//   One: the provider's own `status === 'finished'` on the event (FINISHED below), the rule acceptEvent in src/player-rows.js already applies to this season's
//   files. Every other status the season's list carries is counted by name in the fill's report, and no match of it is asked for.
//
// WHO WRITES WHAT
//   The runner stores files and writes no table. The Worker's hourly lane (src/bsd-player-lane.js writePlayerRows) is still the only writer of the four tables;
//   it reads a past match's four files from PAST_PREFIX and hands them to rowsOfPastMatch. The Worker never asks the provider about a past match.

import { classifyStatus, addTry, MAX_TRIES } from './bsd-lineups.js';
import { isFullTime } from './bsd-finalize.js';
import { COMPETITIONS, PLAYER_PREFIX, ROWS_MARK, RETRY_MS, TRANSIENT_STREAK, INPUT_FILES, acceptEvent, acceptPlayerStats, rowsOfMatch, inputsMark } from './player-rows.js';

/**
 * The provider's season id for 2025-26 in each competition (outbox/bsd-player-numbers-20261231T224927Z.json, `previous.season_id`). The check requires these to
 * be LAST_SEASON_IDS of src/player-rows.js, competition by competition, so the owner's ruling on last season's start reaches every row.
 */
export const PAST_SEASON = Object.freeze({ epl: 337, mls: 159, ucl: 268, europa: 280, conference: 1607, eflchamp: 243, eflcup: 1093, laliga: 294, seriea: 358, bundesliga: 228, ligue1: 317 });
/** The one status that counts as finished. */
export const FINISHED = 'finished';
export const PAST_PREFIX = `${PLAYER_PREFIX}past/`;
/** The lane's last record of the past matches, and the fill's last record of the season's lists; both beside RUN_KEY, outside bsd/ and bsd-players/. */
export const PAST_RUN_KEY = 'ledgers/bsd-player-past-run.json';
export const PAST_FILL_KEY = 'ledgers/bsd-past-season-fill.json';
/** The four things asked about one past match, in the order asked. `what` is the provider's path word and the stored file's name; `name` is the input's name. */
export const PAST_PARTS = Object.freeze([
  Object.freeze({ what: 'event', name: 'event' }),
  Object.freeze({ what: 'player-stats', name: 'playerStats' }),
  Object.freeze({ what: 'stats', name: 'stats' }),
  Object.freeze({ what: 'incidents', name: 'incidents' }),
]);
const WHAT_OF = Object.fromEntries(PAST_PARTS.map((p) => [p.name, p.what]));
const NAME_OF = Object.fromEntries(PAST_PARTS.map((p) => [p.what, p.name]));
export const pastKey = (prefix, id, what) => `${PAST_PREFIX}${prefix}/${id}/${what}.json`;
/** A past match's keys in the order of INPUT_FILES (the order writePlayerRows reads a match's files in); null where a past match has no file (the team sheet). */
export const pastInputKeys = (prefix, id) => INPUT_FILES.map((n) => (WHAT_OF[n] ? pastKey(prefix, id, WHAT_OF[n]) : null));
const PAST_KEY = /^bsd-players\/past\/([a-z0-9]+)\/([0-9]+)\/(event|player-stats|stats|incidents)\.json$/;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const idNumber = (v) => { const n = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null; };
const norm = (s) => String(s ?? '').trim().toLowerCase();

/**
 * The past matches, from the listing of bsd-players/. Each is shaped as a match of src/player-rows.js matchesFrom, with `past: true`: { key, prefix, id, files,
 * final: true, finalizeTries: 0, uploaded }. `final` is true for every one: a past match is stored only when the provider's own event answer said FINISHED
 * (acceptPastEvent), and rowsOfPastMatch judges the stored event again; that status is its finality. `uploaded` is the folder's last write.
 * A folder without its four files is `partial`: a run that died between writes left it, and the next run of the fill asks for it again. It is listed and never
 * read. A folder whose match the store holds is `shadowed`: counted, and never read.
 * @param {{key:string, etag?:string, uploaded?:string|number|Date}[]} playerListing every key under bsd-players/
 * @param {Map<string, object>} [storeMatches] this season's matches, by '<competition>/<id>'
 */
export function pastMatchesFrom(playerListing, storeMatches = new Map()) {
  const folders = new Map();
  let outside = 0, shadowed = 0;
  for (const o of playerListing) {
    const k = PAST_KEY.exec(String(o?.key ?? ''));
    if (!k) continue;
    const [, prefix, id, what] = k;
    if (!Object.hasOwn(COMPETITIONS, prefix)) { if (what === 'event') outside++; continue; }
    const key = `${prefix}/${id}`;
    if (!folders.has(key)) folders.set(key, { key, prefix, id, past: true, final: true, finalizeTries: 0, uploaded: NaN, files: {} });
    const m = folders.get(key);
    m.files[NAME_OF[what]] = String(o.etag ?? '');
    const written = new Date(o.uploaded).getTime();
    if (Number.isFinite(written) && !(m.uploaded >= written)) m.uploaded = written;
  }
  const matches = new Map();
  const partial = [];
  for (const [key, m] of folders) {
    if (storeMatches.has(key)) { shadowed++; continue; }
    if (PAST_PARTS.every((p) => Object.hasOwn(m.files, p.name))) matches.set(key, m);
    else partial.push(m);
  }
  return { matches, partial, outside, shadowed };
}

const byDateThenKey = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
const byCompetitionThenId = (a, b) => (a.competition < b.competition ? -1 : a.competition > b.competition ? 1 : Number(a.id) - Number(b.id));

/**
 * The fill's plan: which listed events to ask the provider about, and where every other one went. `listed` is every event of the eleven season lists,
 * { prefix, id, status, date }; `have` is the past matches already stored whole; `inStore` is the keys of the matches the store (bsd/) holds, which are the
 * hourly passes' own and are never asked for here. Each competition's counts partition its listed events: `finished` is stored + inStore + givenUp + waiting +
 * toAsk, and the rest are in `byStatus` under their own status. `notStored` names every finished match that is not stored and has been asked before, with the
 * provider's last reason; the ones never asked are the rest of `toAsk`. `inStore` names the finished matches the store holds.
 * `todo` is oldest first inside a competition, and the competitions in turn: a short run (the pilot) then reads every competition's answers, not the earliest
 * season's alone.
 * @param {{prefix:string, id:string|number, status:unknown, date:unknown}[]} listed
 * @param {Map<string, object>} have
 */
export function pastTodo(listed, have, { now, ledger = {}, inStore = new Set(), maxTries = MAX_TRIES, retryMs = RETRY_MS }) {
  const zero = () => ({ listed: 0, byStatus: {}, finished: 0, stored: 0, inStore: 0, givenUp: 0, waiting: 0, toAsk: 0 });
  const byCompetition = Object.fromEntries(Object.keys(COMPETITIONS).map((c) => [c, zero()]));
  const counts = { listed: 0, finished: 0, stored: 0, inStore: 0, givenUp: 0, waiting: 0, todo: 0 };
  const ask = Object.fromEntries(Object.keys(COMPETITIONS).map((c) => [c, []]));
  const todo = [], notStored = [], heldByStore = [];
  const seen = new Set();
  for (const e of listed) {
    const c = byCompetition[e.prefix];
    const key = `${e.prefix}/${e.id}`;
    if (!c || seen.has(key)) continue;
    seen.add(key);
    counts.listed++; c.listed++;
    const status = typeof e.status === 'string' && e.status !== '' ? e.status : 'status-absent';
    c.byStatus[status] = (c.byStatus[status] || 0) + 1;
    if (status !== FINISHED) continue;
    counts.finished++; c.finished++;
    if (inStore.has(key)) { counts.inStore++; c.inStore++; heldByStore.push({ competition: e.prefix, id: String(e.id) }); continue; }
    if (have.has(key)) { counts.stored++; c.stored++; continue; }
    const held = ledger[key];
    const state = held && held.tries >= maxTries ? 'given-up' : held && now - Date.parse(held.last) < retryMs ? 'waiting' : 'to-ask';
    if (held) notStored.push({ competition: e.prefix, id: String(e.id), state, reason: held.reason, tries: held.tries, last: held.last });
    if (state === 'given-up') { counts.givenUp++; c.givenUp++; continue; }
    if (state === 'waiting') { counts.waiting++; c.waiting++; continue; }
    counts.todo++; c.toAsk++;
    ask[e.prefix].push({ key, prefix: e.prefix, id: String(e.id), date: typeof e.date === 'string' ? e.date : '' });
  }
  for (const list of Object.values(ask)) list.sort(byDateThenKey);
  for (let i = 0; todo.length < counts.todo; i++) for (const list of Object.values(ask)) if (i < list.length) todo.push(list[i]);
  notStored.sort(byCompetitionThenId);
  heldByStore.sort(byCompetitionThenId);
  return { todo, counts, byCompetition, notStored, inStore: heldByStore };
}

/** The record a run of the fill leaves at PAST_FILL_KEY: the provider's lists as counted, every finished match that is not stored and was asked, and the ones the store holds. */
export const fillRecord = (plan, at) => ({
  lane: 'past-season-fill', at, finished: FINISHED, seasons: { ...PAST_SEASON }, counts: plan.counts, competitions: plan.byCompetition, notStored: plan.notStored, inStore: plan.inStore,
});

/** acceptEvent of src/player-rows.js, and the event must be of the competition's past season: a folder under PAST_PREFIX never holds a match of this season. */
export function acceptPastEvent(body, id, prefix, now) {
  const accepted = acceptEvent(body, id, prefix, now);
  if (!accepted.ok) return accepted;
  const season = idNumber(body.season_id);
  if (season !== PAST_SEASON[prefix]) return { ok: false, reason: `season_mismatch:${season}` };
  return { ok: true };
}

/** The match statistics are kept when they are a JSON object: what they hold is the definition's to judge. */
export const acceptPastStats = (body) => (isObject(body) ? { ok: true } : { ok: false, reason: 'not_json_object' });
/** The match events are kept when they are a JSON object with its list. */
export function acceptPastIncidents(body) {
  if (!isObject(body)) return { ok: false, reason: 'not_json_object' };
  if (!Array.isArray(body.incidents)) return { ok: false, reason: 'incidents_absent' };
  return { ok: true };
}

const ACCEPT = {
  event: (body, m, answers, now) => acceptPastEvent(body, m.id, m.prefix, now),
  playerStats: (body, m, answers) => acceptPlayerStats(body, m.id, answers.event.body),
  stats: (body) => acceptPastStats(body),
  incidents: (body) => acceptPastIncidents(body),
};

const goalsOf = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
/**
 * The goals the event's score names and the goals its match events name. `inScore` is null when either side's score is not a number the provider sent;
 * `inEvents` counts the events the definition reads as goals and the own goals beside them, and is null when there is no list.
 */
export function goalsNamed(event, incidents) {
  const home = goalsOf(event?.home_score), away = goalsOf(event?.away_score);
  const list = Array.isArray(incidents?.incidents) ? incidents.incidents : null;
  return { inScore: home === null || away === null ? null : home + away, inEvents: list === null ? null : list.filter((i) => norm(i?.type) === 'goal').length };
}
/** The score has goals and the match events name none: those events are not the match's record, and a count read from them would be a false 0. */
export const goalsUnrecorded = (named) => named.inScore !== null && named.inScore > 0 && named.inEvents === 0;

/** One question to the provider, read as bytes (the lane's own way, src/bsd-player-lane.js). A network error or a timeout is the provider not answering. */
async function askPart(io, id, what) {
  let r = null;
  try { r = await io.fetch(id, what); } catch { r = null; }
  const kind = r ? classifyStatus(r.status) : 'transient';
  if (kind !== 'ok') return { kind, status: r ? r.status : 0 };
  let body;
  try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(r.buf)); } catch { body = undefined; }
  return { kind, status: 200, buf: r.buf, body };
}

/**
 * Ask the provider the four things about each match of `todo`, in order, and store the four accepted answers verbatim: all four, or nothing. A match costs four
 * requests, so a run never starts a match it has not four requests left for.
 * The stops are capturePlayerFiles's, and so is the ledger: a 401, 402, 403 or 429 ends the run (`ended: 'provider-stop'`, the status in `stopped`); an ask with
 * no answer (a 5xx, a timeout) is not a try, holds the match back RETRY_MS, and TRANSIENT_STREAK of them in a row end the run; a refused answer is a try;
 * `refusedStreak` refused matches in a row with none accepted between them end the run, and none of that run of refusals is counted.
 * `facts` counts, by competition, what the stored answers say about the two things a past match's rows rest on: how many carry the full-time mark this season's
 * matches wait for, how many scores were read as numbers, and how many scores name goals that the match events do not (rowsOfPastMatch refuses those).
 * @param {{ todo: {key:string, prefix:string, id:string}[], io: { fetch: Function, put: Function, readLedger: Function, writeLedger: Function }, now?: number,
 *   maxCalls?: number, refusedStreak?: number }} opts  `io.fetch(id, what)` answers { status, buf }; `io.put(key, buf)` stores one file.
 */
export async function capturePastFiles({ todo, io, now = Date.now(), maxCalls = Infinity, refusedStreak = Infinity }) {
  const done = { lane: 'past-files', todo: todo.length, asked: 0, calls: 0, written: 0, refused: 0, uncounted: 0, transient: 0, stopped: null, ended: null, ledger: 'ok', error: null, refusals: [], facts: {} };
  try {
    const held = await io.readLedger();
    if (held === null) { done.ledger = 'corrupt'; return done; }
    const at = new Date(now).toISOString();
    const next = { ...held };
    const heldBack = [];          // matches the provider did not answer for, in the order asked
    const refusedBefore = [];     // the ledger entries the refusals since the last accepted match replaced
    let streak = 0;
    for (const m of todo) {
      if (done.calls + PAST_PARTS.length > maxCalls) { done.ended = 'call-cap'; break; }
      done.asked++;
      const answers = {};
      let outcome = 'ok';
      for (const part of PAST_PARTS) {
        done.calls++;
        const a = await askPart(io, m.id, part.what);
        if (a.kind === 'stop') { done.stopped = a.status; done.ended = 'provider-stop'; outcome = 'stop'; break; }
        if (a.kind === 'transient') { done.transient++; streak++; heldBack.push(m.key); outcome = 'transient'; break; }
        streak = 0;
        const verdict = a.kind === 'terminal' ? { ok: false, reason: `${part.what}_http_${a.status}` } : ACCEPT[part.name](a.body, m, answers, now);
        if (verdict.ok) { answers[part.name] = a; continue; }
        refusedBefore.push([m.key, next[m.key]]);
        next[m.key] = addTry(next[m.key], verdict.reason, at);
        done.refused++; done.refusals.push({ match: m.key, reason: verdict.reason });
        outcome = 'refused';
        break;
      }
      if (outcome === 'stop') break;
      if (outcome === 'transient') { if (streak >= TRANSIENT_STREAK) { done.ended = 'transient-streak'; break; } continue; }
      if (outcome === 'refused') {
        if (refusedBefore.length < refusedStreak) continue;
        // this many in a row is a statement about the provider, not about these matches: each gets back the entry it had
        for (const [key, before] of refusedBefore) { if (before === undefined) delete next[key]; else next[key] = before; }
        done.uncounted = refusedBefore.length;
        done.ended = 'refused-streak';
        break;
      }
      refusedBefore.length = 0;
      // every write is waited for, so a failed one leaves none in flight behind this function's answer; the folder it leaves is partial and is asked again
      const puts = await Promise.allSettled(PAST_PARTS.map((p) => io.put(pastKey(m.prefix, m.id, p.what), answers[p.name].buf)));
      const failed = puts.find((p) => p.status === 'rejected');
      if (failed) throw failed.reason;
      done.written++;
      const named = goalsNamed(answers.event.body, answers.incidents.body);
      const f = done.facts[m.prefix] ?? (done.facts[m.prefix] = { written: 0, fullTimeMark: 0, scoreRead: 0, goalsUnrecorded: 0 });
      f.written++;
      if (isFullTime(answers.incidents.body)) f.fullTimeMark++;
      if (named.inScore !== null) f.scoreRead++;
      if (goalsUnrecorded(named)) f.goalsUnrecorded++;
      delete next[m.key];
    }
    // matches the provider did not answer for are held back, unless the run ended because it stopped answering: then nothing is recorded about the last run of them
    for (const key of streak >= TRANSIENT_STREAK ? heldBack.slice(0, heldBack.length - streak) : heldBack) {
      const prev = next[key];
      next[key] = { reason: 'transient', tries: prev && Number.isInteger(prev.tries) ? prev.tries : 0, first: prev && prev.first ? prev.first : at, last: at };
    }
    if (JSON.stringify(next) !== JSON.stringify(held)) await io.writeLedger(next);
  } catch (e) {
    done.error = e.message;
    console.error('[BSD-PLAYERS] past files', e.message);
  }
  return done;
}

/**
 * One past match's rows, from its four stored files: rowsOfMatch of src/player-rows.js, handed `final: true` because the stored event says FINISHED (rowsOfMatch
 * refuses any other status itself) and no team sheet. Two refusals are this file's own, and each is recorded with its reason like any other:
 *   the stored event is not of the competition's past season (a folder under PAST_PREFIX is never read as a match of this season, which needs the finishing
 *   pass's mark);
 *   the event's score has goals and the match events name none. Goals and cards are read from the match events, and a past match has no finishing pass that saw
 *   a full-time copy of them, so an events answer that is empty would be stored as 0 goals for every player: unrecorded is never 0.
 */
export function rowsOfPastMatch({ prefix, id, event, playerStats, stats, incidents }, at) {
  const match = { event_id: idNumber(id), competition: prefix, season_id: null, event_date: null, home_team_id: null, away_team_id: null };
  const season = idNumber(event?.season_id);
  if (season !== PAST_SEASON[prefix]) return { ok: false, reason: `the stored event is of season ${season ?? 'unknown'}, and this folder holds season ${PAST_SEASON[prefix]}`, match };
  const named = goalsNamed(event, incidents);
  if (goalsUnrecorded(named)) return { ok: false, reason: `the match events name no goal and the score has ${named.inScore}`, match: { ...match, season_id: season } };
  return rowsOfMatch({ prefix, id, final: true, event, playerStats, stats, lineups: null, incidents }, at);
}

const isCurrent = (s, m) => Boolean(s) && s.definition === ROWS_MARK && s.inputs === inputsMark(m.files);

/**
 * Where every stored past match stands, and the ones with no rows, each with its state and reason (the words of laneReport in src/player-rows.js):
 *   rows            the table holds its rows (`stale` counts the ones made from other files or another definition; they are written again)
 *   refused         the files were read and the match is not one the table holds rows for (the reason is the status row's)
 *   waiting-rows    stored whole; the next pass writes it
 *   waiting-files   a folder without its four files; the fill asks for it again
 * The counts partition the stored folders: `stored` is rows + refused + waitingRows + waitingFiles. A finished match the fill could not store has no folder
 * and is in no count here: the fill's own record (PAST_FILL_KEY) names it with the provider's reason.
 * @param {Map<string, object>} matches the past matches (pastMatchesFrom)
 * @param {object[]} partial the folders without their four files
 * @param {Map<string, {outcome:string, reason:string|null, definition:string, inputs:string}>} status the status rows, by '<competition>/<event id>'
 */
export function pastReport(matches, partial, status) {
  const zero = () => ({ stored: 0, rows: 0, stale: 0, refused: 0, waitingRows: 0, waitingFiles: 0 });
  const competitions = Object.fromEntries(Object.keys(COMPETITIONS).map((c) => [c, zero()]));
  const withoutRows = [];
  const put = (m, state, field, reason) => {
    competitions[m.prefix][field]++;
    withoutRows.push({ competition: m.prefix, id: m.id, state, reason: reason ?? null, stored: Number.isFinite(m.uploaded) ? new Date(m.uploaded).toISOString() : null });
  };
  for (const m of matches.values()) {
    const c = competitions[m.prefix];
    c.stored++;
    const s = status.get(m.key);
    if (s && s.outcome === 'rows') { c.rows++; if (!isCurrent(s, m)) c.stale++; }
    else if (s && s.outcome === 'refused' && isCurrent(s, m)) put(m, 'refused', 'refused', s.reason);
    else put(m, 'waiting-rows', 'waitingRows');
  }
  for (const m of partial) {
    competitions[m.prefix].stored++;
    put(m, 'waiting-files', 'waitingFiles', `the fill stored ${PAST_PARTS.filter((p) => Object.hasOwn(m.files, p.name)).length} of its four files`);
  }
  withoutRows.sort(byCompetitionThenId);
  return { competitions, withoutRows };
}
