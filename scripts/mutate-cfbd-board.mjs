#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cfbd-board.mjs.
 *
 * Each mutation changes ONE thing in a copy of the source (src/ is copied whole into a directory of its own with one file mutated, and the check is aimed at that copy through
 * INDEX_MODULE) and the check must go red for every one. A mutant counts as CAUGHT only when an assertion failed ("N of M passed." with N < M and a FAIL line): a crash, a syntax
 * error or a timeout proves nothing about what the check asserts and is reported as a harness error. A mutation whose anchor is missing or not unique applies NOTHING, so it fails
 * the harness by name instead of passing quietly (the 2026-09-05 harness printed NOT CAUGHT with no mutation applied, which is worse than no test).
 *
 * NOT MUTATED, on purpose: the `.then(() => undefined, handler)` that keeps a background build from becoming an unhandled rejection (src/cfbd.js, cfbdBoardValues). Nothing the
 * check can feed the real worker makes the build reject (cbbdServe turns every failure into a response), so a mutant there would survive and prove nothing. It is the same
 * defensive line src/cbbd.js has; it is not exercised by this check.
 */
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true, recursive: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const tree = (file, text, enc) => {
  const dir = join('src', `.mutant-tree-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir); born.push(dir);
  for (const f of readdirSync('src')) if (f.endsWith('.js')) copyFileSync(join('src', f), join(dir, f));
  writeFileSync(join(dir, file), text, enc);
  return resolve(dir, 'index.js');
};

let lastErr = '';
const run = (env) => {
  let out = '', code = 0;
  lastErr = '';
  try {
    out = execFileSync(process.execPath, ['scripts/check-cfbd-board.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, env: { ...process.env, ...env } });
  } catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};

if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
console.log('baseline: the check passes on clean source\n');

const CFBD = 'cfbd.js', INDEX = 'index.js', CBBD = 'cbbd.js';
const ATTACH = "side.cfbd = { elo: m.elo, spRating: m.spRating, spRank: m.spRank, fpi: m.fpi, conference: m.conference, ratings: isRow(m.ratings) ? structuredClone(m.ratings) : null };";
const M = [
  // the join
  [CFBD, 'a school name two team rows hold still finds ratings', "const solo = school !== null && schools.get(school) === 1;", "const solo = school !== null;"],
  [CFBD, 'a team id two rows hold is resolved to the last row', "claimed.set(k, claimed.has(k) ? null : t);", "claimed.set(k, t);"],
  [CFBD, 'a rating name two rows hold is resolved to the last row', "m.set(k, m.has(k) ? null : r);", "m.set(k, r);"],
  [CFBD, 'a value is coerced to a number (a string "2100" is 2100)', "const isNum = (v) => typeof v === 'number' && Number.isFinite(v);", "const isNum = (v) => v !== null && v !== '' && Number.isFinite(Number(v));"],
  [CFBD, 'Infinity is a number', "const isNum = (v) => typeof v === 'number' && Number.isFinite(v);", "const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);"],
  [CFBD, 'names are not trimmed', "const nameOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);", "const nameOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null);"],
  [CFBD, 'a name is compared case-insensitively', "const nameOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);", "const nameOf = (v) => (typeof v === 'string' && v.trim() !== '' ? v.trim().toLowerCase() : null);"],
  [CFBD, 'spRank is read from the rating', "spRank: s !== null && isNum(s.ranking) ? s.ranking : null,", "spRank: s !== null && isNum(s.rating) ? s.rating : null,"],
  [CFBD, 'spRating is read from the ranking', "spRating: s !== null && isNum(s.rating) ? s.rating : null,", "spRating: s !== null && isNum(s.ranking) ? s.ranking : null,"],
  [CFBD, 'elo is read from the SP+ file', "const e = row('elo'), s = row('sp'), f = row('fpi');", "const e = row('sp'), s = row('sp'), f = row('fpi');"],
  [CFBD, 'fpi is read from the Elo file', "const e = row('elo'), s = row('sp'), f = row('fpi');", "const e = row('elo'), s = row('sp'), f = row('elo');"],
  [CFBD, 'a team without a school is looked up by the empty name', "const row = (which) => (solo ? by[which].get(school) || null : null);", "const row = (which) => (by[which].get(school) || null);"],
  // attaching
  [CFBD, 'a side is handed the map\'s own object', ATTACH, "side.cfbd = m;"],
  [CFBD, 'a side is handed more than the six keys', ATTACH, "side.cfbd = { ...m, team: 'Y' };"],
  [CFBD, 'a side is handed no conference', "conference: m.conference, ratings: isRow(m.ratings)", "ratings: isRow(m.ratings)"],
  [CFBD, 'a side shares the map\'s ratings object (changing a side changes the map, and two sides of one team share rows)', "ratings: isRow(m.ratings) ? structuredClone(m.ratings) : null };", "ratings: m.ratings };"],
  [CFBD, 'a map entry with no ratings crashes or leaves the key out instead of null', "ratings: isRow(m.ratings) ? structuredClone(m.ratings) : null };", "ratings: structuredClone(m.ratings) };"],
  [CFBD, 'the flat elo is the one in the files copy', "elo: m.elo, spRating: m.spRating", "elo: m.fpi, spRating: m.spRating"],
  [CFBD, 'a team id is looked up on the prototype too', "Object.hasOwn(map, k)", "(k in map)"],
  [CFBD, 'a side that did not join gets no key', "} else side.cfbd = null;", "} else { /* no key */ }"],
  [CFBD, 'a side with no ESPN id joins the team with id "null"', "if (k !== null && k !== '' && Object.hasOwn(map, k)) {", "if (Object.hasOwn(map, String(k))) {"],
  // the season
  [CFBD, 'January is the season beginning that January', "Number(m[1]) - (month >= 7 ? 0 : 1)", "Number(m[1])"],
  [CFBD, 'the season starts in August, not July', "month >= 7 ? 0 : 1", "month >= 8 ? 0 : 1"],
  [CFBD, 'any season is read', "if (season !== cfbdSeasonOf(now.toISOString().slice(0, 10))) return { ok: false, why: 'not-the-current-season', season };", ""],
  [CFBD, 'a day with a month 13 is a season', "return month >= 1 && month <= 12 ?", "return month >= 0 ?"],
  // the reads and what they cost
  [CFBD, 'the Elo TTL is not six hours', "elo: { path: '/ratings/elo', ttl: 21600 },", "elo: { path: '/ratings/elo', ttl: 60 },"],
  [CFBD, 'the team table is read from /teams, not /teams/fbs', "teams: { path: '/teams/fbs', ttl: 86400 },", "teams: { path: '/teams', ttl: 86400 },"],
  [CFBD, 'the ceiling counts one season', "export function cfbdWorstCaseMonthlyCalls(days = 31, seasons = 2) {", "export function cfbdWorstCaseMonthlyCalls(days = 31, seasons = 1) {"],
  [CFBD, 'the build reads only the original four files', "const names = Object.keys(CFBD_READS);", "const names = Object.keys(CFBD_READS).filter((n) => !['srs', 'core', 'wepa'].includes(n));"],
  [CFBD, 'only the team table\'s failure is checked', "for (const r of got) if (!r.ok) return r;", "if (!got[0].ok) return got[0];"],
  [CFBD, 'the board\'s age ignores the three added files', "const at = oldestStamp(CFBD_RATING_FILES.map((n) => read[n].at));", "const at = oldestStamp(['elo', 'sp', 'fpi'].map((n) => read[n].at));"],
  [CFBD, 'the board\'s age is the first file\'s, not the oldest', "const at = oldestStamp(CFBD_RATING_FILES.map((n) => read[n].at));", "const at = read.elo.at;"],
  [CFBD, 'an empty team table is a map', "if (Object.keys(map).length === 0) return { ok: false, why: 'no-teams-for-season' };", ""],
  [CFBD, 'the read is made with the season hard-coded', "url: `${CFBD_BASE}${read.path}?year=${season}`", "url: `${CFBD_BASE}${read.path}?year=2026`"],
  [CFBD, 'the vendor host is the basketball one', "export const CFBD_BASE = 'https://api.collegefootballdata.com';", "export const CFBD_BASE = 'https://api.collegebasketballdata.com';"],
  // the map's age and keeping
  [CFBD, 'the map is not kept', "try { await kv.put(key, JSON.stringify(map), { expirationTtl: BOARD_TTL, metadata: { at } }); } catch (e) {", "try { /* not kept */ } catch (e) {"],
  [CFBD, 'the age is the latest stamp, not the earliest', "if (t < oldest) oldest = t;", "if (t > oldest || oldest === Infinity) oldest = t;"],
  [CFBD, 'an unreadable stamp is skipped, not unknown', "if (!Number.isFinite(t)) return null;", "if (!Number.isFinite(t)) continue;"],
  [CFBD, 'a stored map that does not parse is served as it is', "try { kept = JSON.parse(got.value); } catch (_) { kept = null; }", "try { kept = JSON.parse(got.value); } catch (_) { kept = {}; }"],
  [CFBD, 'a KV that cannot be read is called something else', "return { ok: false, why: 'cache-unreadable' };", "return { ok: false, why: 'cache-gone' };"],
  [CFBD, 'a missing KV is not named', "if (!kv) return { ok: false, why: 'cache-missing' };", "if (!kv) return { ok: false, why: 'error' };"],
  // the wait bound
  [CFBD, 'the board waits a minute for the vendor', "setTimeout(() => resolve(LATE), cbbdBoardWaitMs(env))", "setTimeout(() => resolve(LATE), 60000)"],
  [CFBD, 'the background build is not kept alive', "if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(keep);", ""],
  [CFBD, 'a late build says nothing about why', "return { ok: false, why: 'building' };", "return { ok: false, why: 'error' };"],
  // the envelope
  [CFBD, 'the credit names the basketball vendor', "export const CFBD_CREDIT = 'Data provided by CollegeFootballData.com.';", "export const CFBD_CREDIT = 'Data provided by CollegeBasketballData.com.';"],
  [CFBD, 'the envelope does not count the joined sides', "credit: CFBD_CREDIT, sides, joined };", "credit: CFBD_CREDIT, sides, joined: sides };"],
  [CFBD, 'a thrown error is not caught', "} catch (e) {\n    console.error('[CFBD] board values failed:', e && e.name);\n    return { ok: false, why: 'error', season };\n  }", "} finally { }"],
  [CFBD, 'a vendor 4xx is rewritten as the key\'s fault', "code.startsWith('cbbd-') ? code.slice('cbbd-'.length) : resp.status", "code.startsWith('cbbd-') ? 'key' : resp.status"],
  [CFBD, 'a non-array body is accepted', "if (!Array.isArray(rows)) return { ok: false, why: `${name}-not-an-array` };", ""],
  // every field of the files
  [CFBD, 'a file\'s row is forwarded raw, identity and all', "ratings[name] = r !== null ? plainRow(r, RATING_IDENTITY) : null;", "ratings[name] = r;"],
  [CFBD, 'the identity is left on every file (year, team, teamId)', "const RATING_IDENTITY = ['year', 'team', 'teamId'];", "const RATING_IDENTITY = [];"],
  [CFBD, 'the identity omits the year only', "const RATING_IDENTITY = ['year', 'team', 'teamId'];", "const RATING_IDENTITY = ['year'];"],
  [CFBD, 'the identity omits the team name only', "const RATING_IDENTITY = ['year', 'team', 'teamId'];", "const RATING_IDENTITY = ['team'];"],
  [CFBD, 'wepa\'s team id is left on', "const RATING_IDENTITY = ['year', 'team', 'teamId'];", "const RATING_IDENTITY = ['year', 'team'];"],
  [CFBD, 'every file is read from the Elo rows', "const r = row(name);", "const r = row('elo');"],
  [CFBD, 'a row plainRow refused is not counted', "if (r !== null && ratings[name] === null) refused++;", ""],
  [CFBD, 'a team with no row is counted as refused', "if (r !== null && ratings[name] === null) refused++;", "if (ratings[name] === null) refused++;"],
  [CFBD, 'the conference is the Elo file\'s, not the team table\'s', "conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null,", "conference: e !== null && typeof e.conference === 'string' ? e.conference : null,"],
  [CFBD, 'the conference is trimmed', "conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null,", "conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference.trim() : null,"],
  [CFBD, 'a blank conference is kept', "conference: typeof t.conference === 'string' && t.conference.trim() !== '' ? t.conference : null,", "conference: typeof t.conference === 'string' ? t.conference : null,"],
  [CFBD, 'a missing file in `files` crashes the build of the map', "rowsByName(files[n] || [])", "rowsByName(files[n])"],
  [CFBD, 'wepa is read from /ratings/wepa', "wepa: { path: '/wepa/team/season', ttl: 21600 },", "wepa: { path: '/ratings/wepa', ttl: 21600 },"],
  [CFBD, 'the srs TTL is not six hours', "srs: { path: '/ratings/srs', ttl: 21600 },", "srs: { path: '/ratings/srs', ttl: 60 },"],
  [CFBD, 'the core read is dropped from the table', "  core: { path: '/ratings/core', ttl: 21600 },\n", ""],
  [CFBD, 'the rating files include the team table', "Object.keys(CFBD_READS).filter((n) => n !== 'teams')", "Object.keys(CFBD_READS)"],
  [CFBD, 'the map is kept under the old key', "const BOARD_KEY = 'cfbd-board:v2:';", "const BOARD_KEY = 'cfbd-board:v1:';"],
  // plainRow, the copy every file goes through (src/cbbd.js)
  [CBBD, 'plainRow: the depth limit is one too loose', "if (depth > PLAIN_LIMITS.depth) return REFUSED;", "if (depth > PLAIN_LIMITS.depth + 1) return REFUSED;"],
  [CBBD, 'plainRow: the depth limit is one too tight', "if (depth > PLAIN_LIMITS.depth) return REFUSED;", "if (depth >= PLAIN_LIMITS.depth) return REFUSED;"],
  [CBBD, 'plainRow: the leaf limit is one too loose', "if (++leaves > PLAIN_LIMITS.leaves) return REFUSED;", "if (++leaves > PLAIN_LIMITS.leaves + 1) return REFUSED;"],
  [CBBD, 'plainRow: the leaf limit is one too tight', "if (++leaves > PLAIN_LIMITS.leaves) return REFUSED;", "if (++leaves >= PLAIN_LIMITS.leaves) return REFUSED;"],
  [CBBD, 'plainRow: an object counts as a leaf too', "        const inner = walk(v, depth + 1, false);", "        leaves++;\n        const inner = walk(v, depth + 1, false);"],
  [CBBD, 'plainRow: leaves are counted per object, not per row', "  let leaves = 0;\n  const walk = (o, depth, top) => {\n    if (depth > PLAIN_LIMITS.depth) return REFUSED;\n    const out = {};", "  const walk = (o, depth, top) => {\n    let leaves = 0;\n    if (depth > PLAIN_LIMITS.depth) return REFUSED;\n    const out = {};"],
  [CBBD, 'plainRow: a string may be one character longer', "v.length <= PLAIN_LIMITS.string", "v.length <= PLAIN_LIMITS.string + 1"],
  [CBBD, 'plainRow: a string may be one character shorter', "v.length <= PLAIN_LIMITS.string", "v.length < PLAIN_LIMITS.string"],
  [CBBD, 'plainRow: a string is not bounded', "else if (typeof v === 'string' && v.length <= PLAIN_LIMITS.string) out[k] = v;", "else if (typeof v === 'string') out[k] = v;"],
  [CBBD, 'plainRow: an array inside a row is walked as an object', "        if (Array.isArray(v)) return REFUSED;\n", ""],
  [CBBD, 'plainRow: an array row is walked as an object', "if (!isRow(row) || Array.isArray(row)) return null;", "if (!isRow(row)) return null;"],
  [CBBD, 'plainRow: a key may start with an underscore (__proto__)', "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;", "const PLAIN_KEY = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;"],
  [CBBD, 'plainRow: a key may hold a dot', "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;", "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9.]{0,63}$/;"],
  [CBBD, 'plainRow: a key may start with a digit', "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;", "const PLAIN_KEY = /^[A-Za-z0-9][A-Za-z0-9]{0,63}$/;"],
  [CBBD, 'plainRow: a key may be one character longer', "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;", "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,64}$/;"],
  [CBBD, 'plainRow: a key may be one character shorter', "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,63}$/;", "const PLAIN_KEY = /^[A-Za-z][A-Za-z0-9]{0,62}$/;"],
  [CBBD, 'plainRow: the key is not checked at all', "      if (!PLAIN_KEY.test(k)) return REFUSED;\n", ""],
  [CBBD, 'plainRow: a non-finite number is forwarded', "else if (typeof v === 'number') out[k] = Number.isFinite(v) ? v : null;", "else if (typeof v === 'number') out[k] = v;"],
  [CBBD, 'plainRow: a numeric string is coerced', "else if (typeof v === 'string' && v.length <= PLAIN_LIMITS.string) out[k] = v;", "else if (typeof v === 'string' && v.length <= PLAIN_LIMITS.string) out[k] = Number.isFinite(Number(v)) ? Number(v) : v;"],
  [CBBD, 'plainRow: a boolean is refused', "      else if (typeof v === 'boolean') out[k] = v;\n", ""],
  [CBBD, 'plainRow: the identity is left out at every level, not the top', "if (top && omit.includes(k)) continue;", "if (omit.includes(k)) continue;"],
  [CBBD, 'plainRow: the identity is not left out', "      if (top && omit.includes(k)) continue;\n", ""],
  [CBBD, 'plainRow: a value it cannot place is skipped, not refused', "      else return REFUSED;\n", "      else continue;\n"],
  [CBBD, 'plainRow: a refused nested object is dropped, not the row', "        if (inner === REFUSED) return REFUSED;", "        if (inner === REFUSED) continue;"],
  [CBBD, 'plainRow: the result is the row itself, not a copy', "  const got = walk(row, 1, true);\n  return got === REFUSED ? null : got;", "  const got = walk(row, 1, true);\n  return got === REFUSED ? null : (omit.length === 0 ? row : got);"],
  // the route
  [INDEX, 'an nfl side carries a teamId too', "...(sport === 'cfb' ? { teamId: home.team?.id ?? null } : {}),", "...(true ? { teamId: home.team?.id ?? null } : {}),"],
  [INDEX, 'the home side\'s teamId is the away team\'s', "...(sport === 'cfb' ? { teamId: home.team?.id ?? null } : {}),", "...(sport === 'cfb' ? { teamId: away.team?.id ?? null } : {}),"],
  [INDEX, 'the away side has no teamId', "            ...(sport === 'cfb' ? { teamId: away.team?.id ?? null } : {}),\n", ""],
  [INDEX, 'an empty board reads the vendor', "const _cfbd = sport === 'cfb' && games.length > 0 ?", "const _cfbd = sport === 'cfb' ?"],
  [INDEX, 'every football board reads the vendor', "const _cfbd = sport === 'cfb' && games.length > 0 ?", "const _cfbd = sport !== 'cbb' && games.length > 0 ?"],
  [INDEX, 'the envelope is not served', "                ...(_cfbd ? { cfbd: _cfbd } : {}),\n", ""],
  [INDEX, 'the request\'s ctx is not passed', "await cfbdBoard(games, date, env, undefined, ctx) : null;", "await cfbdBoard(games, date, env, undefined) : null;"],
  [INDEX, 'the board reads the day after the board\'s', "await cfbdBoard(games, date, env, undefined, ctx) : null;", "await cfbdBoard(games, '2025-12-06', env, undefined, ctx) : null;"],
];

const texts = { [CFBD]: readFileSync('src/cfbd.js', 'utf8'), [CBBD]: readFileSync('src/cbbd.js', 'utf8'), [INDEX]: readFileSync('src/index.js', 'latin1') };   // src/index.js holds bytes that are not valid UTF-8 on their own: read and written as latin1 so they round-trip exactly
let caught = 0, survived = 0, errors = 0, notApplied = 0;
for (const [file, label, anchor, to] of M) {
  const n = texts[file].split(anchor).length - 1;
  if (n !== 1) { notApplied++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times in ${file}; a mutation that changes nothing proves nothing)`); continue; }
  const mutated = texts[file].replace(anchor, () => to);
  if (mutated === texts[file]) { notApplied++; console.log(`NOT APPLIED  ${label}  (replacement equals the anchor)`); continue; }
  const v = run({ INDEX_MODULE: tree(file, mutated, file === INDEX ? 'latin1' : 'utf8') });
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   ${label}`); }
  else { errors++; console.log(`HARNESS ERR  ${label}  (the check crashed or timed out: that is not a catch) ${lastErr}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 ? 0 : 1);
