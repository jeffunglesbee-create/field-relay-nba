#!/usr/bin/env node
// One-off ESPN reads for the open questions of the soccer name-key work.
//
// docs/CC-CMD-2026-07-02-soccer-player-crosscheck.md (Task 4 addendum 2026-12-05) and
// docs/CC-CMD-2026-07-02-goalscorer-xg.md (addendum 2026-12-05). The owner said "all 3 go" on 2026-12-05.
//
//   --part=unmatched  The 17 BSD names the crosscheck could not match and could not explain (run
//                     47560257944). For each: which ESPN athletes in the same competition pool are
//                     near it, by a COMPUTED rule class, and whether the given-name initials agree.
//   --part=ids        Macià (BSD id 5143) and Purić (BSD id 5154), the two src/identity-resolver.js
//                     ids flagged unconfirmed: what BSD calls those ids (event 8346, through the
//                     relay) and whether ESPN's World Cup rosters hold a name that agrees.
//   --part=uefa       ESPN scoreboards of the three UEFA competitions over the last 28 days, counted
//                     the way the string-form probe counted the leagues (that run saw no UEFA event).
//   --part=summary    ESPN's fifa.world summary, the endpoint the relay's fallback branch reads
//                     (src/index.js, the `keyEvents` branch after `Fall back to ESPN summary`): the
//                     form of the keyEvents text strings.
//
// Scope (ADR-005): site.api.espn.com scoreboard, teams, roster and summary, which the relay or the
// crosscheck already read. An honest User-Agent and NO espn.com Origin or Referer (that practice is
// Task 6 of docs/CC-CMD-2026-10-14-espn-host-flip.md, decided "leave", and is not copied here).
// Every request is counted; the result prints its own denominators (Rule 91). A primary request
// that does not answer 200 turns the run red, with no fallback and no second source.
//
// Usage: node scripts/espn-name-diagnose.mjs --self-test            (offline)
//        node scripts/espn-name-diagnose.mjs --part=<name>          (reads ESPN, prints JSON)

import https from 'node:https';
import { pathToFileURL } from 'node:url';
import { classifyName, extractNames, summarise, bodyText } from './espn-string-form-probe.mjs';

const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const RELAY = process.env.RELAY_URL || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const UA = 'field-relay-espn-name-diagnose/1.0';
const DELAY_MS = 300;

// The 17 names, copied from the result of run 47560257944 (soccer-player-crosscheck, 2026-12-05):
// `unmatched` entries that carry initials and a surname, minus `O. Aydın` (3412), which the crosscheck
// itself explained as ambiguous. [bsdName, bsdPlayerId, bsdSurname, competition key].
const UNMATCHED_17 = [
  ['D. Munie', 9483, 'Munie', 'mls'], ['E. Edwards Jr', 9479, 'Edwards Jr', 'mls'], ['A. Carlos', 5068, 'Carlos', 'mls'],
  ['M. Matvienko', 12619, 'Matvienko', 'ucl'], ['P. Henrique', 12621, 'Henrique', 'ucl'], ['V. Tobias', 12618, 'Tobias', 'ucl'],
  ['M. P. Guerrero', 52452, 'Guerrero', 'europa'],
  ['B. Fontes', 1902, 'Fontes', 'conference'], ['F. Costa', 75341, 'Costa', 'conference'], ['J. Gorby', 889, 'Gorby', 'conference'],
  ['P. Felipe', 4012, 'Felipe', 'eflchamp'],
  ['J. Otto', 2344, 'Otto', 'laliga'], ['G. Moscardo', 898, 'Moscardo', 'laliga'], ['O. E. Hilali', 1275, 'Hilali', 'laliga'],
  ['O. Batista Meier', 41585, 'Batista Meier', 'bundesliga'],
  ['J. Russell Rowe', 9013, 'Russell Rowe', 'ligue1'], ['A. Dønnum', 1950, 'Dønnum', 'ligue1'],
];
// scripts/soccer-player-crosscheck.js, COMPETITIONS (the ESPN league each key reads).
const ESPN_LEAGUE = { mls: 'usa.1', ucl: 'uefa.champions', europa: 'uefa.europa', conference: 'uefa.europa.conf',
  eflchamp: 'eng.2', laliga: 'esp.1', bundesliga: 'ger.1', ligue1: 'fra.1' };
// Copied from scripts/soccer-player-crosscheck.js (it runs main() on load, so it cannot be imported):
// a roster below this size is treated as incomplete and re-read through these contexts.
const MIN_PLAUSIBLE_ROSTER_SIZE = 15;
const ROSTER_FALLBACK_CONTEXTS = ['uefa.champions', 'uefa.europa', 'uefa.europa.conf', 'eng.fa', 'eng.league_cup',
  'esp.copa_del_rey', 'ger.dfb_pokal'];
const WC_EVENT = 8346;
const WC_IDS = [[5143, 'Carlos Macià', 'macia'], [5154, 'Aleksa Puric', 'puric']]; // [bsd id, table variant, folded surname]
const UEFA_LEAGUES = ['uefa.champions', 'uefa.europa', 'uefa.europa.conf'];
const UEFA_LOOKBACK_DAYS = 28;
const WC_FROM = '2026-06-10';
const WC_TO = '2026-07-20';
const SUMMARY_SAMPLE = 12;
const KEY_TYPES = new Set(['goal', 'yellow-card', 'red-card']); // src/index.js, KEY_TYPES in the summary branch

// ── pure functions (the part the self-test pins) ───────────────────────────
function arr(x) { return Array.isArray(x) ? x : []; }

// scripts/soccer-player-crosscheck.js stripAccents + normalizeForMatch, as that script has them.
function weakFold(s) {
  return String(s == null ? '' : s).replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
const STRONG = { 'ø': 'o', 'Ø': 'o', 'æ': 'ae', 'Æ': 'ae', 'œ': 'oe', 'Œ': 'oe', 'ł': 'l', 'Ł': 'l', 'đ': 'd', 'Đ': 'd',
  'ð': 'd', 'þ': 'th', 'ß': 'ss', 'ı': 'i', 'İ': 'i' };
// The stronger fold: the letters NFD does not decompose, then marks, case, punctuation and spacing.
function foldStrong(s) {
  const t = String(s == null ? '' : s).replace(/[øØæÆœŒłŁđĐðþßıİ]/g, c => STRONG[c]).normalize('NFD').replace(/\p{M}/gu, '');
  return t.toLowerCase().replace(/[.'’-]/g, ' ').replace(/\s+/g, ' ').trim();
}
function lev(a, b) {
  const m = a.length; const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    prev = cur;
  }
  return prev[n];
}
const SUFFIX = / (jr|sr|ii|iii|iv)$/;
const CLASS_ORDER = ['EXACT_AFTER_STRONG_FOLD', 'BSD_SUFFIX_DROPPED_BY_ESPN', 'ESPN_SUFFIX_DROPPED_BY_BSD',
  'ESPN_LASTNAME_IS_ONE_TOKEN_OF_BSD_SURNAME', 'BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME',
  'BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME', 'EDIT_DISTANCE_LE_2'];

// Why would this ESPN athlete not match this BSD surname under the crosscheck's weak fold, yet be near it?
function matchClass(bsdSurname, a) {
  const b = foldStrong(bsdSurname);
  const last = foldStrong(a.lastName);
  const full = foldStrong(a.fullName);
  if (!b) return null;
  if (last && b === last) return 'EXACT_AFTER_STRONG_FOLD';
  const bNo = b.replace(SUFFIX, '');
  if (bNo !== b && bNo === last) return 'BSD_SUFFIX_DROPPED_BY_ESPN';
  const lNo = last.replace(SUFFIX, '');
  if (lNo !== last && lNo === b) return 'ESPN_SUFFIX_DROPPED_BY_BSD';
  const bt = b.split(' ');
  if (bt.length > 1 && last && (last === bt[bt.length - 1] || last === bt[0])) return 'ESPN_LASTNAME_IS_ONE_TOKEN_OF_BSD_SURNAME';
  const lt = last.split(' ');
  if (lt.length > 1 && (b === lt[lt.length - 1] || b === lt[0])) return 'BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME';
  if ((' ' + full + ' ').includes(' ' + b + ' ')) return 'BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME';
  if (b.length >= 5 && last.length >= 5 && lev(b, last) <= 2) return 'EDIT_DISTANCE_LE_2';
  return null;
}
function initialsOf(tokens) { return tokens.map(t => t.replace(/[^a-z]/g, '').slice(0, 1)).filter(Boolean); }
function bsdInitials(bsdName, bsdSurname) {
  const t = foldStrong(bsdName).split(' ').filter(Boolean);
  const n = foldStrong(bsdSurname).split(' ').filter(Boolean).length;
  return initialsOf(t.slice(0, Math.max(0, t.length - n)));
}
function espnGivenInitials(fullName, lastName) {
  const ft = foldStrong(fullName).split(' ').filter(Boolean);
  const lt = foldStrong(lastName).split(' ').filter(Boolean);
  const endsWithLast = lt.length > 0 && ft.length >= lt.length && lt.every((t, i) => ft[ft.length - lt.length + i] === t);
  const n = endsWithLast ? lt.length : 1;
  return initialsOf(ft.slice(0, Math.max(0, ft.length - n)));
}
// 'consistent' | 'inconsistent' | 'unknown' (ESPN carries no given name to compare).
function initialsVerdict(bsdName, bsdSurname, a) {
  const bi = bsdInitials(bsdName, bsdSurname);
  if (bi.length === 0) return 'consistent';
  const ei = espnGivenInitials(a.fullName, a.lastName);
  if (ei.length === 0) return 'unknown';
  const k = Math.min(bi.length, ei.length);
  for (let i = 0; i < k; i++) if (bi[i] !== ei[i]) return 'inconsistent';
  return 'consistent';
}
function hitsFor(bsdName, bsdSurname, athletes) {
  const hits = [];
  for (const a of athletes) {
    const cls = matchClass(bsdSurname, a);
    if (cls) hits.push({ cls, rank: CLASS_ORDER.indexOf(cls), initials: initialsVerdict(bsdName, bsdSurname, a), id: a.id, fullName: a.fullName, lastName: a.lastName, teamId: a.teamId });
  }
  const order = { consistent: 0, unknown: 1, inconsistent: 2 };
  hits.sort((x, y) => (order[x.initials] - order[y.initials]) || (x.rank - y.rank));
  return hits;
}
function verdictFor(ownHits, otherHits) {
  const usable = h => h.filter(x => x.initials !== 'inconsistent');
  const own = usable(ownHits);
  if (own.length) return own[0].initials === 'consistent' ? own[0].cls : own[0].cls + '_INITIALS_UNKNOWN';
  if (ownHits.length) return 'SURNAME_HIT_INITIALS_INCONSISTENT';
  const oth = usable(otherHits);
  if (oth.length) return 'ONLY_IN_ANOTHER_POOL:' + oth[0].cls;
  return 'NOT_IN_ANY_POOL';
}
function parseTeamIds(data) {
  const leagues = arr(data && data.sports).flatMap(s => arr(s.leagues));
  const teams = leagues.flatMap(l => arr(l.teams).map(t => (t && t.team) ? t.team : t));
  const list = teams.length ? teams : arr(data && data.teams);
  return list.map(t => (t && t.id != null) ? String(t.id) : '').filter(Boolean);
}
function parseRoster(data, teamId) {
  return arr(data && data.athletes).map(a => ({ id: String(a.id), lastName: a.lastName ? a.lastName : '', fullName: a.fullName ? a.fullName : (a.displayName ? a.displayName : ''), teamId }));
}
function pickEvenly(list, n) {
  if (list.length <= n) return list.slice();
  const out = [];
  for (let i = 0; i < n; i++) out.push(list[Math.round(i * (list.length - 1) / (n - 1))]);
  return out;
}
function summaryTexts(data) {
  return arr(data && data.keyEvents).filter(e => e && e.type && KEY_TYPES.has(e.type.type)).map(e => (typeof e.text === 'string' ? e.text : ''));
}
function formCounts(texts) {
  const t = { strings: texts.length, nonAscii: 0, nonNFC: 0, combiningMark: 0 };
  const ex = { nonAscii: [], nonNFC: [] };
  for (const s of texts) {
    const c = classifyName(s);
    if (c.nonAscii) { t.nonAscii++; if (ex.nonAscii.length < 5) ex.nonAscii.push(s.slice(0, 90)); }
    if (c.nonNFC) { t.nonNFC++; if (ex.nonNFC.length < 5) ex.nonNFC.push(s.slice(0, 90)); }
    if (c.combiningMark) t.combiningMark++;
  }
  return { totals: t, examples: ex };
}

// ── self-test ──────────────────────────────────────────────────
function selfTest() {
  let bad = 0;
  const eq = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ` (want ${JSON.stringify(want)}, got ${JSON.stringify(got)})`));
    if (!ok) bad++;
  };
  const A = (lastName, fullName) => ({ id: '1', lastName, fullName, teamId: 't' });
  eq('the crosscheck fold does NOT fold ø, the strong fold does', [weakFold('Dønnum') === weakFold('Donnum'), foldStrong('Dønnum') === foldStrong('Donnum')], [false, true]);
  eq('the strong fold handles Ł, ß, ı and hyphens', [foldStrong('Łukasz'), foldStrong('Weiß'), foldStrong('Yılmaz'), foldStrong('Min-Jae')], ['lukasz', 'weiss', 'yilmaz', 'min jae']);
  eq('lev', [lev('kitten', 'sitting'), lev('', 'abc'), lev('same', 'same')], [3, 3, 0]);
  eq('class: ø difference', matchClass('Dønnum', A('Donnum', 'Aron Donnum')), 'EXACT_AFTER_STRONG_FOLD');
  eq('class: BSD carries a suffix ESPN drops', matchClass('Edwards Jr', A('Edwards', 'Edwards')), 'BSD_SUFFIX_DROPPED_BY_ESPN');
  eq('class: ESPN carries a suffix BSD drops', matchClass('Edwards', A('Edwards Jr', 'Ed Edwards Jr')), 'ESPN_SUFFIX_DROPPED_BY_BSD');
  eq('class: ESPN last name is one token of a compound BSD surname', matchClass('Russell Rowe', A('Rowe', 'Jordan Russell Rowe')), 'ESPN_LASTNAME_IS_ONE_TOKEN_OF_BSD_SURNAME');
  eq('class: BSD surname is one token of a compound ESPN last name', matchClass('Meier', A('Batista Meier', 'Ole Batista Meier')), 'BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME');
  eq('class: BSD surname is a token run inside the full name only', matchClass('Costa', A('Da Silva', 'Fernando Costa Da Silva')), 'BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME');
  eq('class: edit distance 1 on a 5+ letter surname', matchClass('Munie', A('Muniz', 'Diego Muniz')), 'EDIT_DISTANCE_LE_2');
  eq('class: edit distance is NOT applied below 5 letters', matchClass('Otto', A('Oto', 'Juan Oto')), null);
  eq('class: unrelated surname', matchClass('Costa', A('Silva', 'Pedro Silva')), null);
  eq('class: a one-token run must be whole tokens, not a substring', matchClass('Cost', A('Silva', 'Pedro Costa Silva')), null);
  eq('initials: BSD two initials agree with a two-given-name ESPN name', initialsVerdict('M. P. Guerrero', 'Guerrero', A('Guerrero', 'Marc Pau Guerrero')), 'consistent');
  eq('initials: Y. Enriquez against Ramón Enríquez disagree', initialsVerdict('Y. Enriquez', 'Enriquez', A('Enríquez', 'Ramón Enríquez')), 'inconsistent');
  eq('initials: a compound surname is cut off before the initials are read', initialsVerdict('J. Russell Rowe', 'Russell Rowe', A('Rowe', 'Jordan Russell Rowe')), 'consistent');
  eq('initials: surname tokens are not read as initials (Batista Meier against Ole Carlos Meier)', initialsVerdict('O. Batista Meier', 'Batista Meier', A('Meier', 'Ole Carlos Meier')), 'consistent');
  eq('initials: an ESPN mononym cannot be compared', initialsVerdict('A. Carlos', 'Carlos', A('Carlos', 'Carlos')), 'unknown');
  const own = [{ cls: 'EXACT_AFTER_STRONG_FOLD', initials: 'consistent' }];
  eq('verdict: own-pool consistent hit', verdictFor(own, []), 'EXACT_AFTER_STRONG_FOLD');
  eq('verdict: unknown initials are named', verdictFor([{ cls: 'EXACT_AFTER_STRONG_FOLD', initials: 'unknown' }], []), 'EXACT_AFTER_STRONG_FOLD_INITIALS_UNKNOWN');
  eq('verdict: inconsistent own hit only', verdictFor([{ cls: 'EXACT_AFTER_STRONG_FOLD', initials: 'inconsistent' }], own), 'SURNAME_HIT_INITIALS_INCONSISTENT');
  eq('verdict: another pool only', verdictFor([], own), 'ONLY_IN_ANOTHER_POOL:EXACT_AFTER_STRONG_FOLD');
  eq('verdict: nothing anywhere', verdictFor([], []), 'NOT_IN_ANY_POOL');
  const roster = [A('Donnum', 'Aron Donnum'), A('Other', 'Some Other'), A('Rowe', 'Jordan Rowe')];
  eq('hitsFor ranks consistent initials before class', hitsFor('A. Dønnum', 'Dønnum', roster).map(h => [h.fullName, h.cls, h.initials]), [['Aron Donnum', 'EXACT_AFTER_STRONG_FOLD', 'consistent']]);
  eq('parseTeamIds reads the nested sports shape', parseTeamIds({ sports: [{ leagues: [{ teams: [{ team: { id: 7 } }, { team: { id: '8' } }] }] }] }), ['7', '8']);
  eq('parseTeamIds reads the flat teams shape', parseTeamIds({ teams: [{ id: 3 }, { id: 4 }] }), ['3', '4']);
  eq('parseTeamIds on a body with neither shape is empty', parseTeamIds({ nope: 1 }), []);
  eq('parseRoster reads id, lastName and fullName with displayName as the second source', parseRoster({ athletes: [{ id: 9, lastName: 'L', displayName: 'D L' }, { id: 10, fullName: 'F X' }] }, 't1'),
    [{ id: '9', lastName: 'L', fullName: 'D L', teamId: 't1' }, { id: '10', lastName: '', fullName: 'F X', teamId: 't1' }]);
  eq('pickEvenly keeps the first and the last', pickEvenly([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4), [1, 4, 7, 10]);
  eq('pickEvenly returns everything when n is larger', pickEvenly([1, 2], 5), [1, 2]);
  const dec = 'Ferna\u0301ndez'; // decomposed on purpose: a, then a combining acute
  eq('summaryTexts keeps goal and card keyEvents only, and formCounts counts form', formCounts(summaryTexts({ keyEvents: [
    { type: { type: 'goal' }, text: 'Goal! Plain Name (X) scores' },
    { type: { type: 'substitution' }, text: 'Sub: Ignored' },
    { type: { type: 'yellow-card' }, text: dec + ' booked' },
    { type: { type: 'red-card' }, text: 'Dro Fernández sent off'.normalize('NFC') } ] })).totals,
    { strings: 3, nonAscii: 2, nonNFC: 1, combiningMark: 1 });
  eq('the 17 names are 17, with 17 distinct ids, in 8 competitions that have an ESPN league', [UNMATCHED_17.length, new Set(UNMATCHED_17.map(u => u[1])).size, new Set(UNMATCHED_17.map(u => u[3])).size, UNMATCHED_17.every(u => ESPN_LEAGUE[u[3]])], [17, 17, 8, true]);
  console.log(bad ? `self-test FAILED (${bad})` : 'self-test passed');
  process.exit(bad ? 1 : 0);
}

// ── ESPN and relay reads ──────────────────────────────────────────────
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ''); }
function httpGet(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'User-Agent': UA, 'Accept': 'application/json' } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: bodyText(Buffer.concat(chunks)) }));
    });
    req.setTimeout(20000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}
const tally = {};
// One counted request. Returns { status, json } and never throws; json is null unless the body parsed.
async function read(part, url, opts) {
  const t = tally[part] || (tally[part] = { requests: 0, ok200: 0, notOk: 0, expectedMisses: 0, samples: [] });
  const expectMiss = Boolean(opts && opts.expectMiss);
  t.requests++;
  let status = 0; let json = null; let text = '';
  try {
    const r = await httpGet(url);
    status = r.status; text = r.body;
    if (status === 200) { try { json = JSON.parse(text); } catch (e) { text = 'unparseable JSON: ' + e.message; status = -1; } }
  } catch (e) { text = String(e.message ? e.message : e); }
  if (status === 200) t.ok200++;
  else if (expectMiss) t.expectedMisses++;
  else { t.notOk++; if (t.samples.length < 3) t.samples.push(`${url.replace(ESPN_BASE, '')}: HTTP ${status}: ${text.slice(0, 140).replace(/\s+/g, ' ')}`); }
  await delay(DELAY_MS);
  return { status, json };
}

async function readPool(part, league, withFallback) {
  const row = { league, teamsListed: 0, rostersRead: 0, teamsBelow15: 0, athletes: 0, rescuedByFallback: 0 };
  const tl = await read(part, `${ESPN_BASE}/${league}/teams?limit=100`);
  const teamIds = tl.json ? parseTeamIds(tl.json) : [];
  row.teamsListed = teamIds.length;
  const athletes = [];
  for (const id of teamIds) {
    let roster = [];
    const r = await read(part, `${ESPN_BASE}/${league}/teams/${id}/roster`);
    if (r.json) { roster = parseRoster(r.json, id); row.rostersRead++; }
    if (withFallback && roster.length < MIN_PLAUSIBLE_ROSTER_SIZE) {
      for (const fb of ROSTER_FALLBACK_CONTEXTS) {
        if (fb === league) continue;
        const f = await read(part, `${ESPN_BASE}/${fb}/teams/${id}/roster`, { expectMiss: true });
        const fr = f.json ? parseRoster(f.json, id) : [];
        if (fr.length >= MIN_PLAUSIBLE_ROSTER_SIZE) { roster = fr; row.rescuedByFallback++; break; }
        if (fr.length > roster.length) roster = fr;
      }
    }
    if (roster.length < MIN_PLAUSIBLE_ROSTER_SIZE) row.teamsBelow15++;
    athletes.push(...roster);
  }
  row.athletes = athletes.length;
  return { row, athletes };
}

async function partUnmatched() {
  const keys = Object.keys(ESPN_LEAGUE);
  const pools = {}; const poolRows = [];
  for (const k of keys) {
    const { row, athletes } = await readPool('unmatched', ESPN_LEAGUE[k], true);
    pools[k] = athletes; poolRows.push({ competition: k, ...row });
  }
  const names = UNMATCHED_17.map(([bsdName, bsdPlayerId, bsdSurname, comp]) => {
    const ownHits = hitsFor(bsdName, bsdSurname, pools[comp]);
    const seen = new Set(pools[comp].map(a => a.id));
    const others = keys.filter(k => k !== comp).flatMap(k => pools[k]).filter(a => { if (seen.has(a.id)) return false; seen.add(a.id); return true; });
    const otherHits = hitsFor(bsdName, bsdSurname, others);
    return { bsdName, bsdPlayerId, competition: comp, verdict: verdictFor(ownHits, otherHits), ownPoolHits: ownHits.length, ownPoolTop: ownHits.slice(0, 4), otherPoolTop: otherHits.slice(0, 3) };
  });
  const verdicts = {};
  for (const n of names) verdicts[n.verdict] = (verdicts[n.verdict] || 0) + 1;
  return { part: 'unmatched', verdicts: `${JSON.stringify(verdicts)} of ${names.length} names`, names, pools: poolRows,
    coverage: `${names.length} of ${UNMATCHED_17.length} names searched in the competition's own pool and in the other ${keys.length - 1} pools; ${poolRows.reduce((a, p) => a + p.rostersRead, 0)} of ${poolRows.reduce((a, p) => a + p.teamsListed, 0)} team rosters read, ${poolRows.reduce((a, p) => a + p.teamsBelow15, 0)} teams still under ${MIN_PLAUSIBLE_ROSTER_SIZE} athletes after the fallback contexts; ONE BSD event per competition produced the names (run 47560257944), so this is not a census of any competition` };
}

async function partIds() {
  const out = { part: 'ids', bsd: {}, espn: {} };
  const t = tally.ids || (tally.ids = { requests: 0, ok200: 0, notOk: 0, expectedMisses: 0, samples: [] });
  t.requests++;
  let bsd = null;
  try {
    const r = await httpGet(`${RELAY}/bsd/events/${WC_EVENT}/shotmap`);
    if (r.status === 200) { bsd = JSON.parse(r.body); t.ok200++; } else { t.notOk++; t.samples.push(`relay shotmap: HTTP ${r.status}`); }
  } catch (e) { t.notOk++; t.samples.push('relay shotmap: ' + String(e.message ? e.message : e)); }
  const ap = bsd && bsd.average_positions ? bsd.average_positions : {};
  const positions = [...arr(ap.home).map(p => ({ side: 'home', ...p })), ...arr(ap.away).map(p => ({ side: 'away', ...p }))];
  out.bsd = { event: WC_EVENT, positions: positions.length, ids: WC_IDS.map(([id, variant]) => ({ bsdPlayerId: id, tableVariant: variant, inEvent: positions.filter(p => p.player_id === id) })) };
  const { row, athletes } = await readPool('ids', 'fifa.world', false);
  out.espn = { pool: row, matches: WC_IDS.map(([id, variant, sur]) => {
    const fv = foldStrong(variant);
    const bsdEntry = positions.find(p => p.player_id === id);
    const bsdName = bsdEntry && typeof bsdEntry.name === 'string' ? bsdEntry.name : null;
    const hits = athletes.filter(a => (' ' + foldStrong(a.fullName) + ' ').includes(' ' + sur + ' ') || foldStrong(a.lastName) === sur);
    return { bsdPlayerId: id, tableVariant: variant, variantPresentExactlyAfterFold: athletes.some(a => foldStrong(a.fullName) === fv),
      bsdName, espnSurnameHits: hits.slice(0, 6).map(a => ({ id: a.id, fullName: a.fullName, lastName: a.lastName, teamId: a.teamId,
        initialsAgreeWithBsdName: bsdName ? initialsVerdict(bsdName, bsdName.split(' ').slice(-1)[0], a) : 'no BSD name' })), espnSurnameHitCount: hits.length };
  }) };
  out.coverage = `BSD event ${WC_EVENT} read through the relay (${positions.length} average_positions entries); ESPN fifa.world ${row.rostersRead} of ${row.teamsListed} team rosters read; names only, no ESPN-to-BSD identifier join exists`;
  return out;
}

async function partUefa() {
  const end = new Date();
  const dates = [];
  for (let k = 0; k < UEFA_LOOKBACK_DAYS; k++) dates.push(ymd(new Date(end.getTime() - k * 86400000)));
  const all = []; const leagues = [];
  for (const lg of UEFA_LEAGUES) {
    const row = { league: lg, requests: 0, events: 0, eventsWithDetails: 0, names: 0 };
    for (const d of dates) {
      const r = await read('uefa', `${ESPN_BASE}/${lg}/scoreboard?dates=${d}`);
      row.requests++;
      if (r.json) { const ex = extractNames(r.json); row.events += ex.events; row.eventsWithDetails += ex.eventsWithDetails; row.names += ex.names.length; all.push(...ex.names); }
    }
    leagues.push(row);
  }
  const { totals, examples } = summarise(all);
  const events = leagues.reduce((a, l) => a + l.events, 0);
  const withDetails = leagues.reduce((a, l) => a + l.eventsWithDetails, 0);
  return { part: 'uefa', dates: [dates[dates.length - 1], dates[0]], totals, examples, leagues,
    coverage: `${totals.names} player-name strings from ${withDetails} of ${events} UEFA events (${tally.uefa.ok200} of ${tally.uefa.requests} requests answered 200; ${UEFA_LEAGUES.length} competitions x ${UEFA_LOOKBACK_DAYS} days); non-NFC ${totals.nonNFC} of ${totals.names}; non-ASCII initial ${totals.nonAsciiInitial} of ${totals.names}` };
}

async function partSummary() {
  const days = [];
  for (let t = Date.parse(WC_FROM + 'T00:00:00Z'); t <= Date.parse(WC_TO + 'T00:00:00Z'); t += 86400000) days.push(ymd(new Date(t)));
  const events = [];
  for (const d of days) {
    const r = await read('summary', `${ESPN_BASE}/fifa.world/scoreboard?dates=${d}`);
    if (!r.json) continue;
    for (const ev of arr(r.json.events)) {
      const done = ev && ev.status && ev.status.type && ev.status.type.completed === true;
      if (ev && ev.id != null && done) events.push(String(ev.id));
    }
  }
  const sample = pickEvenly(events, SUMMARY_SAMPLE);
  const texts = []; let withKeyEvents = 0; let read200 = 0;
  for (const id of sample) {
    const r = await read('summary', `${ESPN_BASE}/fifa.world/summary?event=${id}`);
    if (!r.json) continue;
    read200++;
    const tx = summaryTexts(r.json);
    if (tx.length) withKeyEvents++;
    texts.push(...tx);
  }
  const f = formCounts(texts);
  return { part: 'summary', window: [WC_FROM, WC_TO], completedEventsFound: events.length, summariesRead: `${read200} of ${sample.length}`, summariesWithKeyEvents: withKeyEvents, ...f,
    coverage: `${f.totals.strings} goal/card keyEvents text strings from ${withKeyEvents} of ${read200} summaries, sampled evenly from ${events.length} completed fifa.world events found by ${days.length} scoreboard requests (${tally.summary.ok200} of ${tally.summary.requests} requests answered 200); the relay uses these strings as plain text and passes none of them through resolveEntity` };
}

async function main() {
  const arg = process.argv.find(a => a.startsWith('--part='));
  const part = arg ? arg.slice(7) : '';
  const fn = { unmatched: partUnmatched, ids: partIds, uefa: partUefa, summary: partSummary }[part];
  if (!fn) { console.error('usage: --self-test | --part=unmatched|ids|uefa|summary'); process.exit(64); }
  const result = await fn();
  const t = tally[part];
  result.requests = `${t.requests} (${t.ok200} answered 200, ${t.expectedMisses} expected misses in fallback contexts, ${t.notOk} not ok)`;
  if (t.samples.length) result.notOkSamples = t.samples;
  console.log(`### PART ${part}`);
  console.log(JSON.stringify(result, null, 2));
  if (t.notOk > 0) { console.error(`RED: ${t.notOk} request(s) did not answer 200 in part ${part}`); process.exit(2); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--self-test')) selfTest();
  else main().catch(e => { console.error(e); process.exit(1); });
}
